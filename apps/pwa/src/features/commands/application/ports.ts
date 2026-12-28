/** Port-Typen für commands (T112.84) — kein shared/api-Import. */

import type { CommandsListPage } from "../domain/list-page.ts";

/** Kopie aus app/workspace/content.ts (EPIC-P112 T112.146): Kachelinhalt, wie das Raster ihn oeffnet. */
type OpenContent =
  | { kind: "page"; page: "new" | "approvals" | "settings" | "media" | "analyse" | "pc" | "status" | "vault" | "swarms" | "fabric" | "automationen" | "statistics" | "terminal" | "releasenotes" | "pentest" | "mockups" | "netz"; vaultFile?: string; vaultTab?: "wissen"; statTab?: "hosts" | "metriken" | "inferenz" | "evaluation"; hash?: string }
  | { kind: "session"; tab: "chat" | "verlauf" | "bericht" | "diff" | "graph" | "git" | "datei" | "forge" | "suche" | "code" | "umgebung"; file?: string; code?: { path: string; line: number | null }; seq?: number; seqAt?: number }
  | { kind: "file"; target: string; path: string; sha?: string }
  | { kind: "search" }
  | { kind: "browser" }
  | { kind: "devices" };

export type CommandsFieldId =
  | "reply"
  | "new_prompt"
  | "session_title"
  | "code_query"
  | "session_filter";

interface CommandsFieldHandle {
  get(): string;
  set(text: string): void;
}

interface PlanStep {
  op: string;
  args: Record<string, string | number | boolean | null>;
  target: string | null;
  risk: "read" | "write" | "destructive";
  runner: "client" | "hub";
  summary: string;
}

export interface CommandPlan {
  id: string;
  text: string;
  planner: "rules" | "model" | "none";
  steps: PlanStep[];
  question: { param: string; question: string; options: { value: string; label: string }[] } | null;
  refusal: string | null;
}

export interface StepResult {
  op: string;
  ok: boolean;
  detail: string;
  client?: Record<string, string | number | boolean | null>;
}

export interface CommandsSession {
  id: string;
  title?: string | null;
  project: string;
  hostId?: string | null;
  archived?: boolean;
}

export interface CommandsProject {
  path: string;
  name: string;
}

/** Port: Hub-HTTP für Befehle / Schnellsuche-Quellen. */
export interface CommandsClient {
  fleetSessions(): Promise<CommandsSession[]>;
  sessions(): Promise<CommandsSession[]>;
  projects(): Promise<{ projects: CommandsProject[] }>;
  commandPlan(
    text: string,
    context: Record<string, unknown>,
    answers?: Record<string, string>,
  ): Promise<CommandPlan>;
  commandExecute(
    id: string,
    context: Record<string, unknown>,
  ): Promise<{ planId: string; results: StepResult[]; repeated: boolean }>;
  commandTransform(
    text: string,
    transform: string,
  ): Promise<{ text: string; model: string; provider: string; latencyMs: number }>;
}

export type OpenContentRef = {
  sessionId: string;
  hostId?: string;
  content?: OpenContent;
};

/** Port: Route/Kontext/Quellen/Shortcuts — kein Feature→app-/shared-Import außer Allowlist. */
export interface CommandsShell {
  pageHash(page: CommandsListPage): string;
  sessionHash(sessionId: string, hostId?: string | null): string;
  remoteHost(hostId: string | null | undefined): string | null;
  commandContext(): Record<string, unknown>;
  currentField(): CommandsFieldId | null;
  field(id: CommandsFieldId | null): CommandsFieldHandle | undefined;
  getHere(): { sessionId: string | null; hostId: string | null };
  sourcesOf(target: string): {
    label: string;
    excerpt: string | null;
    hash: string | null;
    view?: "forge";
  }[];
  jumpToSource(source: { hash: string | null; view?: "forge" }): void;
  subscribeSources(fn: () => void): () => void;
  readStatusNote(sessionId: string): string;
  requestOpenStatusNote(): void;
  subscribeStatusNotes(fn: () => void): () => void;
  registerShortcut(id: string, handler: (e: KeyboardEvent) => void): () => void;
  preselectProject(path: string): void;
  openContent(ref: OpenContentRef): boolean;
  setOverviewFilter(filter: string): void;
  requestCodeSearch(): void;
  /** EPIC-P128: Sessions-Modal oder weiterer Bildschirm. */
  openLayer(layer: "sessions" | "desk"): void;
  canOpenDesk(): boolean;
  /** Führt die Aktion eines Kürzels aus; falsch, wenn es sie hier gerade nicht gibt (etwa Fenster am Handy). */
  runAction(id: string): boolean;
  showList(on: boolean): boolean;
  /** Einen gesprochenen Satz hören (stt). */
  listen(cb: { onPartial(text: string): void; onHeard(): void; onText(text: string): void; onError(message: string): void }): { stop(): void; cancel(): void };
  /** Ein gesprochener Befehl lief: zählt für den Lernstand der Kürzel. */
  noteSpoken(step: { op: string; args: Record<string, unknown> }): void;
  /** Sprachbeispiele zu Aktionen, die noch nicht sitzen. */
  phrases(): string[];
}
