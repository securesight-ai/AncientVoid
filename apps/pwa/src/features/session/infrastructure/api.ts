/**
 * P101 T101.25 / P112 T112.104 — Session-HTTP je Host (aus shared/api.ts herausgelöst).
 * Genau die Aufrufe, die die Session-Fläche tätigt: die früher aus HubApi kommenden
 * (Flotte, Adapter, Anhänge, Code-Bild, Freigaben, Workspace) stehen seit T112.104 hier
 * mit unveränderten Pfaden und derselben Fehlbehandlung. Der Rest von HubApi gehört
 * app/ (app/api.ts) und den jeweiligen Features.
 */
import type { FileMeta, LeadTarget, LoopSpec, WorkspacePreviewTicket, WorkspaceServiceLogs, WorkspaceStatus } from "@ancientvoid/contracts";
import { errorText } from "../../../shared/i18n/index.ts";
import { clientId } from "../../../shared/session/device.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import type { Http } from "../../../shared/session/http.ts";
import { fetchHeld } from "../../../shared/session/secret-hold.ts";
import type {
  Ack,
  AttachmentRecord,
  MainSyncApplyDto,
  MainSyncCheckDto,
  PcState,
  QueuePatch,
  QueuedPrompt,
  RunEstimate,
  SessionDraft,
  SessionRecord,
  SessionTokenTotals,
  ShellRunDto,
  SteerInput,
  WorkplaceStatus,
} from "../domain/session-dto.ts";
import type { SecondOpinionPreviewDto, SecondOpinionProjectionDto, SecondOpinionSendDto, SecondOpinionWunsch } from "../domain/second-opinion-dto.ts";
import { secondOpinionStand } from "./second-opinion-store.ts";
import type {
  CreateReviewNoteBody,
  DiffHunk,
  ReviewNoteStatus,
  ReviewNoteView,
  SessionDiffResult,
} from "../domain/diff-dto.ts";
import type {
  AdapterInfo,
  AdapterUsage,
  ApprovalRequest,
  ApprovalStatus,
  EnhanceResult,
  FleetHost,
  ModelOption,
} from "../domain/hub-dto.ts";
import type { SessionClient } from "../application/ports.ts";
import { noteApprovalDecided } from "./first-run.ts";


function prefixFor(hostId: string | null | undefined): (path: string) => string {
  const remote = remoteHost(hostId);
  if (!remote) return (path) => path;
  return (path) =>
    path.startsWith("/api/")
      ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}`
      : path;
}

/** EPIC-P57 T57.9: eine entschiedene Freigabe zählt für das einmalige Erfolgssignal des Erststarts. */
function approvalDecided(r: ApprovalRequest): ApprovalRequest {
  noteApprovalDecided();
  return r;
}

/** Feature-eigene Session-HTTP-Methoden (T101.25, erweitert T112.104). */
export function createSessionHttpClient({ api, token, apiResponse, stamped }: Http, hostId?: string | null): SessionClient {
  const P = prefixFor(hostId);
  const client: SessionClient = {
/** EPIC-P67 T67.8: Messung + Probelauf je Session (K10-Stand: lastSyncedAt offline lesbar). */
mainSyncCheck: (sessionId: string) =>
  api<MainSyncCheckDto>(P(`/api/sessions/${encodeURIComponent(sessionId)}/main-sync`)),
/** ADR-0102: `conflictStrategy: "favor-session"` löst Konflikte gunsten der Session; Default bleibt abort. */
mainSyncApply: (sessionId: string, opts: { conflictStrategy?: "abort" | "favor-session" } = {}) =>
  api<MainSyncApplyDto>(P(`/api/sessions/${encodeURIComponent(sessionId)}/main-sync`), { method: "POST", body: JSON.stringify(opts) }),
sessionDiff: (id: string) => api<SessionDiffResult>(P(`/api/sessions/${id}/diff`)),
sessionReviews: (id: string) => api<{ items: ReviewNoteView[]; journalSkippedLines: number }>(P(`/api/sessions/${id}/reviews`)),
createReviewNote: (id: string, body: CreateReviewNoteBody) =>
  api<{ note: ReviewNoteView }>(P(`/api/sessions/${id}/reviews`), { method: "POST", body: JSON.stringify(body) }),
updateReviewNote: (id: string, noteId: string, text: string) =>
  api<{ note: ReviewNoteView }>(P(`/api/sessions/${id}/reviews/${noteId}`), { method: "PATCH", body: JSON.stringify({ text }) }),
deleteReviewNote: (id: string, noteId: string) =>
  api<{ ok: boolean }>(P(`/api/sessions/${id}/reviews/${noteId}`), { method: "DELETE", body: "{}" }),
setReviewNoteStatus: (id: string, noteId: string, status: ReviewNoteStatus) =>
  api<{ note: ReviewNoteView }>(P(`/api/sessions/${id}/reviews/${noteId}/status`), { method: "POST", body: JSON.stringify({ status }) }),
/** Vorschau des gebündelten Prompts — derselbe Code, der später versendet. */
previewReviewFeedback: (id: string, noteIds: string[]) =>
  api<{ prompt: string; needsAttachment: boolean }>(P(`/api/sessions/${id}/reviews/preview`), { method: "POST", body: JSON.stringify({ noteIds }) }),
sendReviewFeedback: async (id: string, body: { noteIds: string[]; targetSessionId?: string; operationId: string }): Promise<{ ok: boolean; detail?: string; prompt?: string }> => {
  const res = await fetch(P(`/api/sessions/${id}/reviews/send`), {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token()}` },
    body: JSON.stringify(body),
  });
  const parsed = (await res.json().catch(() => ({}))) as { ok?: boolean; detail?: string; prompt?: string };
  if (typeof parsed.ok === "boolean" && parsed.ok) return { ok: true, prompt: parsed.prompt };
  return { ok: false, detail: parsed.detail ?? `${res.status} ${res.statusText}` };
},
/** T2.7: request a higher budget for a parked-for-budget session.
 * Applied immediately (200) if this hub has no approvals configured,
 * otherwise parked pending a write-class approval (422, same
 * ack.ok===false shape as /steer). */
requestBudgetTopUp: (id: string, budgetUsd: number, reason?: string) =>
  api<{ ok: boolean; detail?: string }>(P(`/api/sessions/${id}/budget`), {
    method: "POST",
    body: JSON.stringify({ budgetUsd, ...(reason ? { reason } : {}) }),
  }),
/** T2.2 expand-on-tap: full hunks for one file, after /diff collapsed
 * them under K3. `commit` lädt den Hunk aus genau diesem
 * Commit-Abschnitt (AC-P2-1), ohne ihn gegen das Arbeitsverzeichnis
 * aufzulösen. */
sessionDiffHunk: (id: string, path: string, commit?: string) =>
  api<{ path: string; hunks: DiffHunk[] }>(
    P(`/api/sessions/${id}/diff/hunk?path=${encodeURIComponent(path)}${commit ? `&commit=${commit}` : ""}`),
  ),
events: (id: string, afterSeq = 0, limit = 500) =>
  api<{ seq: number; type: string; summary: string; ts: string; payload: unknown; blobRef: string | null }[]>(
    P(`/api/sessions/${id}/events?afterSeq=${afterSeq}&limit=${limit}`),
  ),
/** ADR-0084 (BUG-0184): die Token-Bilanz der Session — erzeugt vs. verarbeitet.
 * Abgeleitet aus dem EventStore; `lastSeq` ist nur der Cache-Schlüssel. */
sessionTokens: (id: string) => api<SessionTokenTotals>(P(`/api/sessions/${id}/tokens`)),
eventBlob: async (sessionId: string, blobRef: string): Promise<string> => {
  const hash = blobRef.replace(/^sha256:/, "");
  const res = await fetch(P(`/api/sessions/${encodeURIComponent(sessionId)}/blobs/${encodeURIComponent(hash)}`), {
    headers: { authorization: `Bearer ${token()}` },
  });
  if (!res.ok) throw new Error(`Details konnten nicht geladen werden (${res.status}).`);
  return res.text();
},
workplace: (id: string) => api<WorkplaceStatus>(P(`/api/sessions/${id}/workplace`)),
/** Commit the session worktree and merge it into the project checkout. */
applyToProject: async (id: string): Promise<{ ok: boolean; into?: string; commit?: string; files?: number; detail?: string }> => {
  const res = await fetch(P(`/api/sessions/${id}/apply`), {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token()}` },
    body: "{}",
  });
  return (await res.json().catch(() => ({ ok: false, detail: `${res.status} ${res.statusText}` }))) as {
    ok: boolean;
    into?: string;
    commit?: string;
    files?: number;
    detail?: string;
  };
},
resumeSession: (id: string, releaseWriter = false) =>
  api<{ ok: boolean; detail?: string }>(P(`/api/sessions/${id}/resume`), { method: "POST", body: JSON.stringify({ releaseWriter }) }),
/** BUG-0126 (ADR-0070): tote Native-Bindung droppen, Kontext aus dem Verlauf neu aufbauen. */
repairSession: (id: string) =>
  api<{ ok: boolean; detail?: string }>(P(`/api/sessions/${id}/repair`), { method: "POST", body: "{}" }),
/** EPIC-P92: ein Ergebnis dauerhaft sichern (Mensch: tut; ein Agent bekommt `approvalId` statt einer Id). */
saveSessionArtifact: (sessionId: string, path: string) =>
  api<{ ok: boolean; attachmentId?: string; approvalId?: string; detail?: string }>(P(`/api/sessions/${sessionId}/artifacts`), { method: "POST", body: JSON.stringify({ path }) }),
stopSession: (id: string) =>
  api<{ ok: boolean }>(P(`/api/sessions/${id}/stop`), { method: "POST", body: "{}" }),
suggestFocus: (id: string) =>
  api<SessionRecord>(P(`/api/sessions/${id}/focus`), { method: "POST", body: "{}" }),
/** T8.4 (ADR-0025): the shared draft of a session. */
draft: (id: string) => api<SessionDraft>(P(`/api/sessions/${id}/draft`)),
saveDraft: async (id: string, text: string, attachmentIds: string[], baseRevision: number): Promise<{ ok: true; draft: SessionDraft } | { ok: false; current: SessionDraft }> => {
  const res = await fetch(P(`/api/sessions/${id}/draft`), {
    method: "PUT",
    headers: { "content-type": "application/json", authorization: `Bearer ${token()}` },
    body: JSON.stringify({ text, attachmentIds, baseRevision }),
  });
  const body = (await res.json().catch(() => ({}))) as SessionDraft & { current?: SessionDraft; error?: string };
  if (res.status === 409 && body.current) return { ok: false, current: body.current };
  if (!res.ok) throw new Error(body.error ?? `${res.status} ${res.statusText}`);
  return { ok: true, draft: body };
},
/** EPIC-P15 T15.4: is this session open in a terminal at the PC? */
sessionPc: (id: string) => api<PcState>(P(`/api/sessions/${id}/pc`)),
/** EPIC-P15 T15.3: prompts waiting for the running turn. */
/** EPIC-P21 T21.2: proposal for handing a session to another provider. */
handoverDraft: (id: string) =>
  api<{ prompt: string; adapter: string; model: string | null; reason: { category: string; title: string; detail: string } | null }>(P(`/api/sessions/${id}/handover`)),
handover: (id: string, body: { adapter: string; model?: string; prompt: string }) => api<SessionRecord>(P(`/api/sessions/${id}/handover`), { method: "POST", body: JSON.stringify(body) }),
/** EPIC-P117 T117.12 (ADR-0155 §3): Aufträge der Zweitmeinung — der Abbruch trägt einen leeren JSON-Körper (Fastify weist Content-Type ohne Körper ab). */
secondOpinionLinks: (id: string) => stamped<SecondOpinionProjectionDto>(P(`/api/sessions/${id}/second-opinion`)),
secondOpinionPreview: (id: string, body: SecondOpinionWunsch) =>
  api<SecondOpinionPreviewDto>(P(`/api/sessions/${id}/second-opinion/preview`), { method: "POST", body: JSON.stringify(body) }),
secondOpinionSend: (id: string, body: SecondOpinionWunsch & { consent: string }) =>
  api<SecondOpinionSendDto>(P(`/api/sessions/${id}/second-opinion`), { method: "POST", body: JSON.stringify(body) }),
secondOpinionAbort: (id: string, requestId: string) =>
  api<SecondOpinionSendDto>(P(`/api/sessions/${id}/second-opinion/${encodeURIComponent(requestId)}/abort`), { method: "POST", body: "{}" }),
secondOpinionStand: (id: string) => secondOpinionStand(id, () => client.secondOpinionLinks(id)),
/** EPIC-P117 T117.15: der Führungsweg derselben Route — `lead: true` mit Auftrags-ID; die Antwort nennt die Session, die jetzt führt. */
handoverLead: (id: string, body: { requestId: string; target: LeadTarget; prompt: string }) =>
  api<{ requestId: string; from: string; to: string; state: "arrived" }>(P(`/api/sessions/${id}/handover`), {
    method: "POST",
    // Die Route nimmt ein neues Ziel als `adapter`/`model` oben, die Rückkehr als `target` (ADR-0155, Beispielpayloads).
    body: JSON.stringify(
      body.target.kind === "new"
        ? { lead: true, requestId: body.requestId, prompt: body.prompt, adapter: body.target.adapter, ...(body.target.model ? { model: body.target.model } : {}) }
        : { lead: true, requestId: body.requestId, prompt: body.prompt, target: body.target },
    ),
  }),
handoverReclaim: (id: string) =>
  api<{ from: string; requestId: string; state: "reclaimed" }>(P(`/api/sessions/${id}/handover`), { method: "POST", body: JSON.stringify({ lead: "reclaim" }) }),
runEstimate: (id: string) => api<RunEstimate>(P(`/api/sessions/${id}/estimate`)),
sessionQueue: (id: string) => api<QueuedPrompt[]>(P(`/api/sessions/${id}/queue`)),
removeQueued: (id: string, queueId: string) => api<{ ok: boolean }>(P(`/api/sessions/${id}/queue/${queueId}`), { method: "DELETE" }),
/** BUG-0114: einen vorgemerkten Prompt sofort in die laufende Unterhaltung senden.
 * BUG-0115: Fastify weist einen POST mit JSON-Content-Type und leerem Body
 * mit 400 ab — deshalb ein explizit leerer JSON-Body statt gar keins. */
sendQueuedNow: (id: string, queueId: string) => api<Ack>(P(`/api/sessions/${id}/queue/${queueId}/send`), { method: "POST", body: JSON.stringify({}) }),
/** ADR-0085: eine vorgemerkte Meldung nachtraeglich aendern — Text und/oder Stelle. */
editQueued: (id: string, queueId: string, patch: QueuePatch) =>
  api<Ack>(P(`/api/sessions/${id}/queue/${queueId}`), { method: "PATCH", body: JSON.stringify(patch) }),
sessions: () => api<SessionRecord[]>(P("/api/sessions")),
session: (id: string) => api<SessionRecord>(P(`/api/sessions/${id}`)),
shell: (id: string, command: string) =>
  api<ShellRunDto>(P(`/api/sessions/${encodeURIComponent(id)}/shell`), { method: "POST", body: JSON.stringify({ command }) }),
shellStop: (id: string, runId: string) =>
  api<unknown>(P(`/api/sessions/${encodeURIComponent(id)}/actions/runs/${encodeURIComponent(runId)}/stop`), { method: "POST" }),
steer: async (id: string, input: SteerInput, inputId?: string, takeover = false, queue?: boolean): Promise<Ack> => {
  const res = await fetchHeld(P(`/api/sessions/${id}/steer`), {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token()}` },
    body: JSON.stringify({ ...input, clientId: clientId(), ...(inputId ? { inputId } : {}), ...(takeover ? { takeover } : {}), ...(queue !== undefined ? { queue } : {}) }),
  });
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; detail?: string; error?: string; code?: string };
  // Held and not released: the draft stays in the composer.
  if (res.status === 428) return { ok: false, detail: errorText(body.code, body.detail ?? "428") };
  // Two possible failure shapes from the server: a rejected Ack
  // ({ok:false, detail}) or a validation error ({error}, e.g. empty
  // text) — normalize both into one Ack so callers only check one thing.
  if (typeof body.ok === "boolean") return { ok: body.ok, ...(body.detail ? { detail: body.detail } : {}) };
  return { ok: false, detail: body.error ?? `${res.status} ${res.statusText}` };
},
/** T8.6: rename and pin. autoResumeOnLimit: ADR-0076 Nachtrag — Option
 * „nach dem Limit-Fenster automatisch weitermachen" (Menschen, kein Agent). */
setSessionMeta: (id: string, meta: { title?: string | null; pinned?: boolean; autoResumeOnLimit?: boolean }) =>
  api<SessionRecord>(P(`/api/sessions/${id}/meta`), { method: "POST", body: JSON.stringify(meta) }),
setArchived: (id: string, archived: boolean) =>
  api<SessionRecord>(P(`/api/sessions/${id}/archive`), {
    method: "POST",
    body: JSON.stringify({ archived }),
  }),
setDone: (id: string, done: boolean) =>
  api<SessionRecord>(P(`/api/sessions/${id}/done`), {
    method: "POST",
    body: JSON.stringify({ done }),
  }),
/** Delete for good — events, worktree, row. 409 while it runs. */
deleteSession: (id: string) => api<void>(P(`/api/sessions/${id}`), { method: "DELETE", body: "{}" }),
createSession: (body: {
  /** Entweder `adapter` oder `loop` (EPIC-P19). */
  adapter?: string;
  project: string;
  /** EPIC-P19: Loop / Dark Factory; ohne Angabe startet die Session wie bisher. */
  loop?: LoopSpec;
  prompt?: string;
  model?: string;
  budgetUsd?: number | null;
  args?: { skill?: string; agent?: string; permissionMode?: string; effort?: string };
  /** ADR-0057: Arbeitsort; ohne Angabe eigener Worktree. */
  workspaceMode?: "worktree" | "direct";
  confirmDirty?: boolean;
  /** ADR-0081: parallels Schreiben in einem Nicht-Git-Ordner ausdrücklich bestätigt. */
  confirmSharedFolder?: boolean;
  /** Adoption (ADR-0011): continue an externally discovered session. */
  adoptNativeSessionId?: string;
  /** ADR-0040: continue as a copy (a run still open elsewhere is not shared) and keep its title. */
  adoptFork?: boolean;
  title?: string;
  /** Read-only mirror (ADR-0011 Erweiterung): show an observed opencode
   * session's chat without adopting or running anything. */
  mirrorNativeSessionId?: string;
  attachmentIds?: string[];
}) =>
  api<SessionRecord>(P("/api/sessions"), {
    method: "POST",
    body: JSON.stringify(body),
  }),
/** Ab hier T112.104: bisher aus HubApi (shared/api.ts) bezogen — Pfade, Bodies und Fehler unverändert. */
/** ADR-0017: die Flotten-Sicht; ein älterer Hub ohne /api/fleet wirft, die Aufrufer fangen. */
fleet: () => api<{ self: string; hosts: FleetHost[]; sessions: SessionRecord[] }>(P("/api/fleet")),
adapters: () => api<AdapterInfo[]>(P("/api/adapters")),
/** ADR-0018: null when the adapter has no catalog (free text then);
 * defaultModel is the registration's configured model. */
warmEvo: async (model, signal) => remoteHost(hostId) ? null : apiResponse("/api/inference/evo", {
  method: "POST", body: JSON.stringify({ model }), signal,
}),
adapterModels: (id: string) => api<{ models: ModelOption[] | null; defaultModel: string | null; customIds?: string[]; catalogError?: string }>(P(`/api/adapters/${encodeURIComponent(id)}/models`)),
adapterUsage: (id: string) => api<AdapterUsage>(P(`/api/adapters/${id}/usage`)),
/** T1.5-8: one prompt-enhance call. */
enhancePrompt: (adapter: string, project: string, text: string) =>
  api<EnhanceResult>(P("/api/prompt-enhance"), { method: "POST", body: JSON.stringify({ adapter, project, text }) }),
attachment: (id: string) => api<AttachmentRecord>(P(`/api/attachments/${id}`)),
/** The file itself as an object URL — the token stays in a header, never in a URL. */
attachmentUrl: async (id: string): Promise<string> => {
  const res = await fetch(P(`/api/attachments/${id}/content`), { headers: { authorization: `Bearer ${token()}` } });
  if (!res.ok) throw new Error(`${res.status}`);
  return URL.createObjectURL(await res.blob());
},
codeMeta: (target: string, path: string) => api<FileMeta>(P(`/api/code/meta?${target}&path=${encodeURIComponent(path)}`)),
/** Originalbytes als Object-URL — der Token bleibt im Header, nie in einer URL. */
codeRawUrl: async (target: string, path: string, rev: string): Promise<string> => {
  const res = await fetch(P(`/api/code/raw?${target}&path=${encodeURIComponent(path)}&rev=${rev}`), { headers: { authorization: `Bearer ${token()}` } });
  if (!res.ok) throw new Error(res.status === 409 ? "Die Datei hat sich geändert — neu laden." : `${res.status}`);
  return URL.createObjectURL(await res.blob());
},
/** Bytes eines Bildes, das ein Werkzeug gelesen hat — ohne Revisionsprüfung,
 * weil die Vorschau die Datei so zeigt, wie sie jetzt ist. Der Token bleibt im
 * Header; in der Bild-URL steckt nie ein Geheimnis. */
toolImageBlobUrl: async (target: string, path: string): Promise<string> => {
  const res = await fetch(P(`/api/code/raw?${target}&path=${encodeURIComponent(path)}`), { headers: { authorization: `Bearer ${token()}` } });
  if (!res.ok) throw new Error(`${res.status}`);
  return URL.createObjectURL(await res.blob());
},
/** T2.4/T2.6: the approval queue. 501 (approvals not configured on this
 * hub) is treated as "no queue" by callers, not a hard error. */
approvals: (status?: ApprovalStatus) =>
  api<ApprovalRequest[]>(P(`/api/approvals${status ? `?status=${status}` : ""}`)),
/** T2.5: WebAuthn passkey registration + the biometric decide path for
 * `destructive` approvals. 501 (webauthn not configured) is a real, common state. */
decideApproval: (id: string, decision: "approve" | "reject", reason?: string, answers?: Record<string, string>, options?: { withoutPasskey?: true }) =>
  api<ApprovalRequest>(P(`/api/approvals/${id}/decide`), {
    method: "POST",
    body: JSON.stringify({
      decision,
      ...(reason ? { reason } : {}),
      ...(answers ? { answers } : {}),
      // BUG-0483: die ausdrückliche Freigabe ohne Passkey trägt die Markierung.
      ...(options?.withoutPasskey ? { withoutPasskey: true } : {}),
    }),
  }).then(approvalDecided),
webauthnAssertOptions: (approvalId: string) =>
  api<unknown>(P(`/api/approvals/${approvalId}/webauthn/assert-options`), { method: "POST", body: "{}" }),
decideApprovalBiometric: (approvalId: string, decision: "approve" | "reject", response: unknown, reason?: string) =>
  api<ApprovalRequest>(P(`/api/approvals/${approvalId}/webauthn/decide`), {
    method: "POST",
    body: JSON.stringify({ decision, response, ...(reason ? { reason } : {}) }),
  }).then(approvalDecided),
webauthnStatus: () => api<{ registered: boolean }>(P("/api/webauthn/status")),
webauthnRegisterOptions: () => api<unknown>(P("/api/webauthn/register/options"), { method: "POST", body: "{}" }),
webauthnRegisterVerify: (response: unknown) =>
  api<{ ok: boolean }>(P("/api/webauthn/register/verify"), { method: "POST", body: JSON.stringify(response) }),
/** EPIC-P29 T29.6: Workspace-Status (K7-Projektion), Logs, menschlicher Retry, Preview-Ticket. */
workspaceStatus: (id: string) => api<WorkspaceStatus>(P(`/api/sessions/${id}/workspace`)),
workspaceServiceLogs: (id: string, serviceId: string) =>
  api<WorkspaceServiceLogs>(P(`/api/sessions/${id}/workspace/services/${encodeURIComponent(serviceId)}/logs`)),
workspaceRetry: (id: string) =>
  api<{ ok: boolean; detail?: string }>(P(`/api/sessions/${id}/workspace/retry`), { method: "POST", body: "{}" }),
workspacePreviewTicket: (id: string, serviceId: string) =>
  api<WorkspacePreviewTicket>(P(`/api/sessions/${id}/workspace/services/${encodeURIComponent(serviceId)}/preview-ticket`), { method: "POST", body: "{}" }),
/** Die Proxy-Basis für iframes: Ticket statt Bearer (ADR-0051 §6). */
workspaceProxyBase: (id: string, serviceId: string) => P(`/api/sessions/${id}/workspace/services/${encodeURIComponent(serviceId)}/proxy`),
  };
  return client;
}
