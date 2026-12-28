/**
 * DTOs der Session-HTTP (T112.104) — aus `shared/api.ts` herausgelöst bzw. Kopie aus
 * shared/api.ts (EPIC-P112 T112.104): SessionRecord hat mehrere Nutzer (app/ hat die
 * eigene Kopie), der Rest gehört allein der Session. Spiegel der Hub-Antworten, wie
 * `@ancientvoid/contracts` sie teilt; was dort fehlt, steht lokal.
 */
import type { ContextMetadata } from "@ancientvoid/contracts";
import type { QueueDeliveryState } from "@ancientvoid/contracts";
import type { PullRequestState, SessionActivity, SessionCheckpoint, SessionPlan, SessionRecord as SessionContract, SessionStand, SideStatus, WorkState } from "@ancientvoid/contracts";

export interface SessionRecord extends Pick<SessionContract, "originIntent" | "focus" | "handoverFrom"> {
  harness?: SessionContract["harness"];
  id: string;
  adapter: string;
  project: string;
  worktreeSha: string | null;
  status: string;
  /** Detailed session response, backed by the Hub's activity register. */
  openActivities?: SessionActivity[];
  /** ADR-0174: Arbeitsplan und jüngster Checkpoint, wie der Hub sie aus dem Journal faltet; fehlen in der Liste und auf älteren Hubs. */
  plan?: SessionPlan | null;
  checkpoint?: SessionCheckpoint | null;
  /** EPIC-P100 / ADR-0157: Nebenstatus (abgeleitet, fehlt auf älteren Hubs). */
  sideStatus?: SideStatus;
  /** EPIC-P123 / ADR-0165: vom Hub abgeleitetes Etikett und seine Fakten (fehlt auf älteren Hubs). Die PWA zeigt sie, sie rät nichts. */
  stand?: SessionStand;
  workState?: WorkState;
  pullRequest?: PullRequestState;
  /** ADR-0162: „erledigt“, von einem Menschen gesetzt; fehlt auf älteren Hubs. */
  doneAt?: string | null;
  doneBy?: string | null;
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

export interface WorkplaceStatus {
  mode: "worktree" | "direct" | "unknown";
  path: string;
  baseline: SessionRecord["workspaceBaseline"];
  drift: { headMoved: boolean; branchChanged: boolean; head: string | null; branch: string | null } | null;
  leaseGeneration: number | null;
}

/** EPIC-P67 T67.8: Messung + Probelauf einer Session (GET /api/sessions/:id/main-sync). */
export interface MainSyncCheckDto {
  sessionId: string;
  branch: string;
  behind: number;
  ahead: number;
  clean: boolean;
  conflicts: string[] | null;
  checkedAt: string;
  lastSyncedAt: string | null;
}

/** POST-Ergebnis des Anwendens (ADR-0088/0102): `autoResolved` nennt die
 * Dateien, deren Konflikte `favor-session` automatisch gelöst hat. */
export interface MainSyncApplyDto {
  outcome: "applied" | "conflict" | "skipped" | "failed";
  from?: string;
  to?: string;
  files?: string[];
  autoResolved?: string[];
  reason?: string;
  detail?: string;
}

/** T7.10 — mirrors `@ancientvoid/contracts`'s AttachmentRecord. */
export interface AttachmentRecord {
  id: string;
  name: string;
  mimeType: string;
  bytes: number;
  kind: "image" | "pdf" | "office" | "text" | "audio" | "video" | "other";
  createdAt: string;
  extraction: { status: "pending" | "done" | "failed" | "none"; method: string | null; chars: number; error: string | null };
}

export type SteerInput =
  | {
      kind: "prompt";
      text: string;
      attachmentIds?: string[];
      /** EPIC-P117 (ADR-0155 §2): die Einmalwahl — das Modell für genau diesen Zug; braucht `HarnessFeatures.turnModel: "restart"`. */
      model?: string;
    }
  | { kind: "stop" }
  | { kind: "park" }
  | { kind: "resume" }
  | { kind: "configure"; model?: string; permissionMode?: string; effort?: string | null };

/** EPIC-P15 T15.4 */
export interface PcState {
  open: boolean;
  kind?: "interactive" | "background";
  name?: string | null;
  state?: string | null;
  nativeSessionId?: string;
}

/** EPIC-P15 T15.3: a prompt held back until the turn ends. */
/** EPIC-P21 T21.3: what comparable finished turns say about a running one. */
export interface RunEstimate {
  state: "no-data" | "too-few" | "ok";
  n: number;
  basis: "session" | "model" | "adapter" | "none";
  medianMs: number | null;
  p80Ms: number | null;
  tokensPerSec: number | null;
  /** BUG-0167: Median/Zahl der eigenen Züge dieser Session (ab 2; nur mit Session-ID). */
  sessionMedianMs?: number | null;
  sessionTurns?: number;
}

export interface QueuedPrompt {
  delivery?: QueueDeliveryState;
  id: string;
  text: string;
  createdAt: string;
  actor: string | null;
  attachments: number;
  /** ADR-0085: Stelle in der Reihe (niedrig = geht zuerst raus). Ein aelterer Hub
   *  liefert sie nicht — dann gilt die Ankunftsreihenfolge. */
  position?: number;
}

/** ADR-0085: nachtraegliche Aenderung an einer vorgemerkten Meldung. */
export interface QueuePatch {
  text?: string;
  move?: "front" | "back";
}

export interface Ack {
  ok: boolean;
  detail?: string;
}

/** T8.4: a session's shared, revisioned draft (ADR-0025). */
export interface SessionDraft {
  sessionId: string;
  text: string;
  attachmentIds: string[];
  revision: number;
  updatedAt: string | null;
  device: string | null;
}

/** ADR-0084: Was eine Session an Tokens **erzeugt** hat und was ihre Aufrufe
 * **verarbeitet** haben — zwei verschiedene Dinge (BUG-0184). null = niemand hat
 * es gemeldet, nicht „0“. */
export interface SessionTokenTotals {
  generated: number | null;
  processed: number | null;
  contextFill: number | null;
  contextMetadata?: ContextMetadata | null;
  cacheRead: number | null;
  usageEvents: number;
  estimated: boolean;
  lastSeq: number;
}

/** EPIC-P126 (ADR-0168): der Lauf eines getippten Befehls, wie die Route ihn meldet. */
export interface ShellRunDto {
  id: string;
  status: string;
}
