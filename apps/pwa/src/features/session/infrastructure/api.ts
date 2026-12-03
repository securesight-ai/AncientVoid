/**
 * P101 T101.25 — Session-HTTP (aus shared/api.ts herausgelöst).
 * HubApi behält sessions/session/createSession/steer/meta/archive/delete
 * für andere Features; session-exklusive Methoden leben nur hier.
 */
import type { LoopSpec } from "@ancientvoid/contracts";
import { errorText } from "../../../shared/i18n/index.ts";
import { clientId } from "../../../shared/session/device.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import { api } from "../../../shared/session/http.ts";
import { fetchHeld } from "../../../shared/session/secret-hold.ts";
import { getToken } from "../../../shared/session/token.ts";
import type {
  DiffHunk,
  MainSyncApplyDto,
  MainSyncCheckDto,
  PcState,
  QueuedPrompt,
  ReviewNoteStatus,
  ReviewNoteView,
  RunEstimate,
  SessionDiffResult,
  SessionDraft,
  SessionRecord,
  SessionTokenTotals,
  SteerInput,
  Ack,
  QueuePatch,
  CreateReviewNoteBody,
  WorkplaceStatus,
} from "../../../shared/api.ts";
import type { SessionClient } from "../application/ports.ts";

function prefixFor(hostId: string | null | undefined): (path: string) => string {
  const remote = remoteHost(hostId);
  if (!remote) return (path) => path;
  return (path) =>
    path.startsWith("/api/")
      ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}`
      : path;
}

/** Feature-eigene Session-HTTP-Methoden (T101.25). */
export function createSessionHttpClient(hostId?: string | null): SessionClient {
  const P = prefixFor(hostId);
  return {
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
    headers: { "content-type": "application/json", authorization: `Bearer ${getToken()}` },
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
    headers: { authorization: `Bearer ${getToken()}` },
  });
  if (!res.ok) throw new Error(`Details konnten nicht geladen werden (${res.status}).`);
  return res.text();
},
workplace: (id: string) => api<WorkplaceStatus>(P(`/api/sessions/${id}/workplace`)),
/** Commit the session worktree and merge it into the project checkout. */
applyToProject: async (id: string): Promise<{ ok: boolean; into?: string; commit?: string; files?: number; detail?: string }> => {
  const res = await fetch(P(`/api/sessions/${id}/apply`), {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${getToken()}` },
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
resumeSession: (id: string) =>
  api<{ ok: boolean; detail?: string }>(P(`/api/sessions/${id}/resume`), { method: "POST", body: "{}" }),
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
    headers: { "content-type": "application/json", authorization: `Bearer ${getToken()}` },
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
steer: async (id: string, input: SteerInput, inputId?: string, takeover = false, queue?: boolean): Promise<Ack> => {
  const res = await fetchHeld(P(`/api/sessions/${id}/steer`), {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${getToken()}` },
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
  args?: { skill?: string; agent?: string; permissionMode?: string };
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
  })
  };
}
