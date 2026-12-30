import type { ComponentChildren } from "preact";
import type { PlanProgress, PullRequestState, SessionStand, SessionTextHit, SideStatus, ToolAssessment, ToolQuestion, WorkState } from "@ancientvoid/contracts";

/** Schmale Session-Sicht für Übersicht — kein shared/api. */
export interface OverviewSession {
  id: string;
  adapter: string;
  project: string;
  status: string;
  createdAt: string;
  model: string | null;
  lastSeq: number;
  costUsd: number;
  updatedAt: string;
  tokensEst: number;
  metrics?: {
    cost: "unknown" | "partial" | "estimated" | "native";
    tokens: "unknown" | "partial" | "estimated" | "native";
    counters: { turns: number; costTurns: number; tokenTurns: number };
  };
  hostId?: string;
  title?: string | null;
  archived?: boolean;
  pinned?: boolean;
  lastActivity?: { text: string; type: string; at: string } | null;
  focus?: { text: string } | null;
  originIntent?: string | null;
  handoverFrom?: string | null;
  /** EPIC-P100 / ADR-0157: Nebenstatus neben dem Hauptstatus. */
  sideStatus?: SideStatus;
  /** EPIC-P123 / ADR-0165: vom Hub abgeleitetes Etikett und seine Fakten (fehlt auf älteren Hubs). Die PWA zeigt sie, sie rät nichts. */
  stand?: SessionStand;
  workState?: WorkState;
  pullRequest?: PullRequestState;
  doneAt?: string | null;
  doneBy?: string | null;
  /** ADR-0181: Stand der To-do-Liste vom Hub (fehlt auf älteren Hubs). */
  planProgress?: PlanProgress | null;
}

/** Freigabe mit den Feldern, die die Karte und das Frageformular aus approvals lesen. */
export interface OverviewApproval {
  id: string;
  sessionId: string;
  class: "read" | "write" | "destructive";
  status: "pending" | "approved" | "rejected" | "timed_out";
  timeoutAt: string;
  reasonRequired: boolean;
  summary: string;
  tool?: { name: string; input: string; questions?: ToolQuestion[] };
  assessment?: ToolAssessment | null;
}

export interface OverviewHost {
  hostId: string;
  label?: string;
  self: boolean;
  state: string;
  lastSyncAt: string | null;
  detail: string | null;
  sessions: number;
}

export interface OverviewProject {
  path: string;
  name: string;
  branch: string | null;
  isGit?: boolean;
}

export interface OverviewClient {
  projects: () => Promise<{ projects: OverviewProject[]; warnings: string[] }>;
  searchAll: (input: { q: string; scope: "sessions"; limit: number }) => Promise<{
    sessions: SessionTextHit[];
    sessionTotal: number;
  }>;
  createSession: (body: { adapter: string; project: string }) => Promise<OverviewSession>;
  forHost: (hostId: string | null | undefined) => {
    setArchived: (id: string, archived: boolean) => Promise<OverviewSession>;
    setSessionMeta: (id: string, meta: { pinned?: boolean }) => Promise<OverviewSession>;
    /** ADR-0162: „erledigt“ setzt und hebt nur ein Mensch. */
    setDone: (id: string, done: boolean) => Promise<OverviewSession>;
    deleteSession: (id: string, stopFirst: boolean) => Promise<void>;
  };
}


export interface OverviewHashes {
  graph: (sessionId: string, hostId?: string | null) => string;
  session: (sessionId: string, hostId?: string | null, seq?: number) => string;
}

export interface OverviewFirstRun {
  arm: () => void;
  dismissSignal: () => void;
  signalPending: () => boolean;
  subscribe: (fn: () => void) => () => void;
}

/** Gerätezustand der Übersicht (Browser-Storage hinter dem Port, Ablage in infrastructure/prefs.ts). */
export interface OverviewPrefs {
  statusFilter: () => string;
  view: () => string | null;
  setView: (view: string) => void;
  /** Reihenfolge der Gruppen, wie der Mensch sie haben will; fehlende Gruppen kommen hinten dazu. */
  sectionOrder?: () => string[];
  setSectionOrder?: (order: string[]) => void;
  /** Eigene Reihenfolge der Unterhaltungen in einer Gruppe; unbekannte kommen hinten dazu. */
  sessionOrder?: (section: string) => string[];
  setSessionOrder?: (section: string, keys: string[]) => void;
  sectionOpen: (section: string) => boolean;
  setSectionOpen: (section: string, open: boolean) => void;
  quietChoice: () => boolean | null;
  setQuietChoice: (open: boolean) => void;
  headOpen: () => boolean;
  setHeadOpen: (open: boolean) => void;
  /** Die gewählte Reihenfolge („geaendert“ | „stand“); `null` = noch keine Wahl (P0079). */
  sortierung?: () => string | null;
  setSortierung?: (wahl: string) => void;
}

interface OverviewSeen {
  subscribe(listener: () => void): () => void;
  key: (hostKey: string, sessionId: string) => string;
  init: (sessions: { key: string; lastSeq: number }[]) => void;
  isUnseen: (key: string, lastSeq: number) => boolean;
}

/** Der Anzeigezustand einer Session, wie die Übersicht ihn liest — die Regel besitzt session. */
type OverviewDisplayState = "working" | "approval" | "question" | "done" | "error" | "quiet";

export interface OverviewDisplayInput {
  status: string;
  question?: boolean;
  unseen?: boolean;
}

/** Port: die Statusregel ohne Feature→session-Import; app/ bindet den Eigentümer. */
export interface OverviewDisplay {
  state(input: OverviewDisplayInput): OverviewDisplayState;
  label(input: OverviewDisplayInput): string;
  needsYou(state: OverviewDisplayState): boolean;
}

export interface OverviewShell {
  /** Die Übersicht hat genau ein Textfeld: den Statusfilter. */
  registerField: (id: "session_filter", field: { get: () => string; set: (v: string) => void }) => () => void;
  registerShortcut: (id: string, handler: (e: KeyboardEvent) => void) => () => void;
  seen: OverviewSeen;
  renderDiscovery: (props: { onOpen: (session: OverviewSession) => void }) => ComponentChildren;
  renderHandover: (props: {
    session: OverviewSession;
    onClose: () => void;
    onHandedOver: (created: OverviewSession) => void;
  }) => ComponentChildren;
  /** EPIC-P117 T117.15: „Hier weiterarbeiten…“ — der Führungswechsel (ADR-0155 §4); `onMoved` nennt die Session, die jetzt führt. */
  renderLeadHandover: (props: { session: OverviewSession; onClose: () => void; onMoved: (targetId: string) => void }) => ComponentChildren;
  renderCardDecision: (props: { req: OverviewApproval; onDecided: () => void }) => ComponentChildren;
}
