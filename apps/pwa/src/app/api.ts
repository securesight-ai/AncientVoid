/**
 * T112.104 — die HTTP-Aufrufe, die app/ selbst tätigt (Shell-Status, Fensterränder,
 * Kachel, Start, Push) und die es Features als Werkzeug übergibt (Modell-Katalog für
 * die Loops, Steuerweg für Entwürfe, Übergabe-Modal der Session). Herausgelöst aus
 * shared/api.ts; Pfade, Bodies und Fehlbehandlung sind unverändert.
 *
 * Die DTOs sind Kopie aus shared/api.ts (EPIC-P112 T112.104): Typen sind Technik,
 * app/ und die Features lesen dieselben Antworten je aus ihrer eigenen Kopie.
 * createHubApi mit allen Endpunkten gibt es hier nicht mehr — der Rest lebt in den
 * Features (features/<f>/infrastructure/api.ts).
 */
import type { RewriteEngine, SkippedEngine } from "@ancientvoid/contracts";
import type { PullRequestState, SessionActivity, SessionRecord as SessionContract, SessionStand, SideStatus, WorkState } from "@ancientvoid/contracts";
import { errorText } from "../shared/i18n/index.ts";
import { clientId } from "../shared/session/device.ts";
import { remoteHost } from "../shared/session/host.ts";
import { api, appHttp } from "../shared/session/http.ts";
import { fetchHeld } from "../shared/session/secret-hold.ts";
import { getToken } from "../shared/session/token.ts";

export interface SessionRecord extends Pick<SessionContract, "originIntent" | "focus" | "handoverFrom"> {
  harness?: SessionContract["harness"];
  id: string;
  adapter: string;
  project: string;
  worktreeSha: string | null;
  status: string;
  /** Detailed session response, backed by the Hub's activity register. */
  openActivities?: SessionActivity[];
  /** EPIC-P100 / ADR-0157: Nebenstatus (abgeleitet, fehlt auf älteren Hubs). */
  sideStatus?: SideStatus;
  /** EPIC-P123 / ADR-0165: vom Hub abgeleitetes Etikett und seine Fakten (fehlt auf älteren Hubs). Die PWA zeigt sie, sie rät nichts. */
  stand?: SessionStand;
  workState?: WorkState;
  pullRequest?: PullRequestState;
  createdAt: string;
  model: string | null;
  /** ADR-0033: the permission mode the session runs in; absent on older hubs. */
  permissionMode?: string | null;
  effort?: string | null;
  /** ADR-0011: wer die Session führt; `mirror` = nur beobachtet (kein Arbeitsort). */
  controlMode?: "observed" | "managed" | "controllable" | "mirror";
  /** ADR-0057: belegter Arbeitsort; `unknown` = Altdaten ohne Beleg, fehlt auf älteren Hubs. */
  workspaceMode?: "worktree" | "direct" | "unknown";
  workspaceBaseline?: { checkoutId: string; head: string | null; branch: string | null; dirty: string[]; dirtyTruncated: boolean } | null;
  budgetUsd: number | null;
  adapterVersion: string;
  lastSeq: number;
  costUsd: number;
  updatedAt: string;
  /** ADR-0006 — summed from real per-event usage where an adapter reports
   * it (claude); 0 means "unreported", not "confirmed zero" (same caveat
   * as costUsd). */
  tokensEst: number;
  /** T7.7 (ADR-0023): how far costUsd/tokensEst can be trusted. Missing
   * from older hubs. */
  metrics?: {
    cost: "unknown" | "partial" | "estimated" | "native";
    tokens: "unknown" | "partial" | "estimated" | "native";
    counters: { turns: number; costTurns: number; tokenTurns: number };
  };
  /** T2.7/ADR-0008: why a "parked" session is paused — null otherwise, or
   * for a manually parked session that predates this field. */
  parkReason: "manual" | "budget" | "daily_cap" | null;
  /** Real user request (2026-09-19): continue the exact same worker from
   * a desktop terminal. Present only for a genuinely live session on a
   * genuinely tmux-backed hub (see routes.ts's withAttachCmd) — absent
   * otherwise, never a fabricated command. */
  attachCmd?: string;
  /** T5.5: terminal command that opens this provider session natively on
   * the PC; only present between turns and when the native id is known. */
  openCmd?: string;
  /** EPIC-P6: the hub this session lives on (absent on old hubs). */
  hostId?: string;
  /** First line of the start prompt (null for sessions without one). */
  title?: string | null;
  /** Session files live in their own git worktree, not the project checkout. */
  worktree?: { path: string; branch: string };
  /** Hidden from the overview until the Archiv chip is on. */
  archived?: boolean;
  /** T8.6: pinned to the top of the overview. */
  pinned?: boolean;
  /** ADR-0076 Nachtrag (Limit-Wiederaufnahme): Option dieser Session — nach
   * einem Kontingent-/Rate-Limit-Fenster automatisch fortsetzen. */
  autoResumeOnLimit?: boolean;
  /** P5: counts prompts; a plan made on an older value is refused (T9.3). */
  inputRevision?: number;
  /** T8.1: the last understandable action (absent on older hubs). */
  lastActivity?: { text: string; type: string; at: string } | null;
}

type ApprovalClass = "read" | "write" | "destructive";
type ApprovalStatus = "pending" | "approved" | "rejected" | "timed_out";

/** T7.2 — lokal für Hub-Antworttypen (PWA-Approvals-Feature hat eigene Ports). */
interface ToolQuestion {
  question: string;
  header?: string;
  options: { label: string; description?: string }[];
  multiSelect: boolean;
  required?: boolean;
}

export interface ApprovalRequest {
  id: string;
  sessionId: string;
  class: ApprovalClass;
  action: string;
  summary: string;
  createdAt: string;
  timeoutAt: string;
  status: ApprovalStatus;
  reasonRequired: boolean;
  reason: string | null;
  decidedAt: string | null;
  decidedByLabel: string | null;
  signature: string | null;
  /** T7.2: a provider's own tool request or question. */
  tool?: { name: string; input: string; questions?: ToolQuestion[] };
  /** T7.3: what the decision released and what became of it. */
  operation?: { state: "pending" | "rejected" | "timed_out" | "dispatching" | "done" | "failed" | "uncertain"; outcome: string | null };
  /** T7.9: the gatekeeper's label (never a decision). */
  assessment?: ToolAssessment | null;
}

interface ToolAssessment {
  toolRisk: "READ_ONLY" | "LOCAL_WRITE" | "DESTRUCTIVE" | "EXFILTRATION";
  securityGate: "CLEAN" | "WARNING" | "CRITICAL_BLOCK";
  source: "model" | "rules" | "fallback";
  confidence: { toolRisk: number | null; securityGate: number | null };
  model: string | null;
  latencyMs: number | null;
  notes: string[];
}

/** ADR-0017 — one host in the fleet overview. */
export interface FleetHost {
  hostId: string;
  /** Readable host name (own hostname / peer tailnet name). */
  label?: string;
  self: boolean;
  url: string | null;
  state: "reachable" | "stale" | "offline" | "incompatible" | "unauthorized";
  lastSyncAt: string | null;
  detail: string | null;
  sessions: number;
}

type ToolGate = "native" | "sandbox" | "allowlist" | "bypass" | "none";
interface HarnessFeatures {
  followUp: boolean;
  interrupt: boolean;
  toolGate: ToolGate;
  questions: boolean;
  modelChoice: "start" | "none";
  /** ADR-0033: model changeable after the start. Absent on older hubs. */
  modelSwitch?: boolean;
  /** EPIC-P117 (ADR-0155 §2): a model for exactly one turn, bound by a restart. Absent or "none" = off. */
  turnModel?: "none" | "restart";
  /** ADR-0158: die Effort-Stufe ist wählbar (Stufen je Modell im Katalog). */
  effortChoice?: boolean;
  /** ADR-0033: selectable permission modes, provider-specific names. */
  permissionModes?: readonly string[];
  skills: boolean;
  agents: boolean;
  images: boolean;
  files: boolean;
  contextFork: boolean;
}

export interface AdapterInfo {
  id: string;
  version: string;
  capabilities: { reasoning: boolean; tools: boolean; cost: boolean; steer: boolean; /** ADR-0085: Zustellung mitten im laufenden Zug zugesagt (Pi). */ midTurnInput?: boolean; /** ADR-0076: "live" = Eingaben laufen mitten im Zug durch. */ promptDelivery?: "live" | "next-turn"; usage: boolean; contextWindowTokens?: number | null; features: HarnessFeatures; /** ADR-0036: external continuation command; absent = none declared. */ resume?: { argv: string[]; ref: "native" | "token"; hub?: true; auto?: true }; /** ADR-0042: slash commands the harness provably executes when driven; absent/empty = none — show that honestly. */ commands?: readonly { name: string; description: string; scope: "start" | "steer" | "both" }[] };
  /** BUG-0061: server-side truth whether "Verbessern" has a one-shot
   * enhancer for this registration. Absent = older hub → the composer's
   * legacy id-set fallback decides. */
  enhance?: boolean;
}

interface ModelOption {
  id: string;
  label?: string;
  /** ADR-0158: Effort-Stufen, die dieses Modell kennt (schwächste zuerst); fehlt = keine wählbar. */
  efforts?: readonly string[];
  /** ADR-0158: Standard des Anbieters — nur Anzeige. */
  defaultEffort?: string;
}

interface UsageWindow {
  id: string;
  utilization: number;
  resetsAt: string;
}

interface UsageQuota {
  windows: UsageWindow[];
  overageAvailable?: boolean;
  overageBlockedReason?: string;
}

export interface AdapterUsage {
  adapterId: string;
  /** Adapter-type capability (ADR-0004) — false means "verified absent for
   * this adapter", never a guess. */
  supported: boolean;
  /** null: no observation yet (or unsupported) — never a stale/implied 0%. */
  quota: UsageQuota | null;
  observedAt: string | null;
}

type SteerInput =
  | { kind: "prompt"; text: string; attachmentIds?: string[]; /** EPIC-P117 (ADR-0155 §2): Modell für genau diesen Zug. */ model?: string }
  | { kind: "stop" }
  | { kind: "park" }
  | { kind: "resume" }
  | { kind: "configure"; model?: string; permissionMode?: string; effort?: string | null };

interface Ack {
  ok: boolean;
  detail?: string;
}

interface EnhanceResult {
  enhanced: string;
  costUsd?: number;
  latencyMs: number;
  /** Absent on hubs before EPIC-P68. */
  engine?: RewriteEngine;
  skipped?: SkippedEngine[];
}

/** T8.3: Web Push state of this hub, subscriptions with delivery status. */
interface PushState {
  enabled: boolean;
  publicKey: string | null;
  subscriptions: {
    id: number;
    device: string | null;
    service: string;
    createdAt: string;
    quiet: { from: number; to: number; tzOffsetMinutes: number } | null;
    done: boolean;
    lastOkAt: string | null;
    lastError: string | null;
    lastErrorAt: string | null;
    gone: boolean;
    mine: boolean;
  }[];
}

function createAppApi(P: (path: string) => string) {
  return {
    sessions: (init?: RequestInit) => appHttp.stamped<SessionRecord[]>(P("/api/sessions"), init),
    session: (id: string) => api<SessionRecord>(P(`/api/sessions/${id}`)),
    /** ADR-0017: Flotten-Sicht; ein älterer Hub ohne /api/fleet wirft, die Aufrufer fangen. */
    fleet: (init?: RequestInit) => appHttp.stamped<{ self: string; hosts: FleetHost[]; sessions: SessionRecord[] }>(P("/api/fleet"), init),
    /** EPIC-P6: lernt die eigene Host-Id, bevor eine Session öffnet. */
    fleetHello: () => api<{ hostId: string; protocolVersion: number }>(P("/api/fleet/hello")),
    adapters: (init?: RequestInit) => api<AdapterInfo[]>(P("/api/adapters"), init),
    /** ADR-0018: null when the adapter has no catalog (free text then);
     * defaultModel is the registration's configured model. */
    adapterModels: (id: string) => api<{ models: ModelOption[] | null; defaultModel: string | null; customIds?: string[]; catalogError?: string }>(P(`/api/adapters/${encodeURIComponent(id)}/models`)),
    adapterUsage: (id: string, init?: RequestInit) => api<AdapterUsage>(P(`/api/adapters/${id}/usage`), init),
    /** The approval queue as the shell counts it; decisions macht das Approvals-Feature. */
    approvals: (status?: ApprovalStatus, init?: RequestInit) =>
      api<ApprovalRequest[]>(P(`/api/approvals${status ? `?status=${status}` : ""}`), init),
    /** T1.5-8: one prompt-enhance call — für das Übergabe-Modal der Session (Übergabetext verbessern). */
    enhancePrompt: (adapter: string, project: string, text: string) =>
      api<EnhanceResult>(P("/api/prompt-enhance"), { method: "POST", body: JSON.stringify({ adapter, project, text }) }),
    /** EPIC-P21 T21.2: proposal for handing a session to another provider (Modal der Session aus der Übersicht). */
    handoverDraft: (id: string) =>
      api<{ prompt: string; adapter: string; model: string | null; reason: { category: string; title: string; detail: string } | null }>(P(`/api/sessions/${id}/handover`)),
    handover: (id: string, body: { adapter: string; model?: string; prompt: string }) => api<SessionRecord>(P(`/api/sessions/${id}/handover`), { method: "POST", body: JSON.stringify(body) }),
    /** BUG-0126 (ADR-0070): tote Native-Bindung droppen, Kontext aus dem Verlauf neu aufbauen. */
    repairSession: (id: string) =>
      api<{ ok: boolean; detail?: string }>(P(`/api/sessions/${id}/repair`), { method: "POST", body: "{}" }),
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
    /** T8.3 (ADR-0026): Web Push — app/push.ts liest und meldet das Gerät. */
    push: () => api<PushState>(P("/api/push")),
    pushSubscribe: (body: { endpoint: string; keys: { p256dh: string; auth: string }; oldEndpoint?: string; quiet?: { from: number; to: number; tzOffsetMinutes: number } | null; done?: boolean; locale?: "de" | "en" }) =>
      api<{ ok: boolean }>(P("/api/push/subscriptions"), { method: "POST", body: JSON.stringify(body) }),
    pushUnsubscribe: (endpoint: string) => api<{ ok: boolean }>(P("/api/push/subscriptions"), { method: "DELETE", body: JSON.stringify({ endpoint }) }),
  };
}

export type AppApi = ReturnType<typeof createAppApi>;

/** This hub. */
export const hubApi: AppApi = createAppApi((path) => path);

const hostClients = new Map<string, AppApi>();

/**
 * EPIC-P6: the same calls for one host of the fleet — through this hub's
 * /api/hosts/<hostId>/… route (answered locally for its own id).
 * Je Host immer derselbe Client: Effekte hängen daran, ein neuer lüde die Übergabe neu und überschriebe den Text.
 */
export function hostApi(hostId: string | null | undefined): AppApi {
  const remote = remoteHost(hostId);
  if (!remote) return hubApi;
  let client = hostClients.get(remote);
  if (!client) hostClients.set(remote, (client = createAppApi((path) => (path.startsWith("/api/") ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}` : path))));
  return client;
}
