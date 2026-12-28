import type { ComponentChildren } from "preact";
import type { ToolAssessment, ToolQuestion } from "@ancientvoid/contracts";
import type { NyxDisplayStateOf } from "../domain/nyx-state.ts";

/** Schmale Session-Sicht für Nyx — kein shared/api. */
export interface NyxSession {
  id: string;
  project: string;
  status: string;
  title?: string | null;
  archived?: boolean;
  hostId?: string;
}

/** Freigabe mit den Feldern, die die Karte und das Frageformular aus approvals lesen. */
export interface NyxApproval {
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

/** Port: der Hub-Stand der Shell — Nyx fragt den Hub nicht selbst ab. */
export interface NyxHub {
  useStatus(): { connected: boolean; sessions: readonly NyxSession[]; approvals: readonly NyxApproval[] };
  refresh(): void;
}

/** Port: Hub-HTTP ohne shared/api (T112.77). */
export interface NyxClient {
  decideApproval(
    id: string,
    decision: "approve" | "reject",
    reason?: string,
    answers?: Record<string, string>,
  ): Promise<unknown>;
}

/** Port: Anzeigezustand ohne Feature→session-Import; app/ bindet den Eigentümer. */
export interface NyxDisplay {
  state: NyxDisplayStateOf;
}

/** Port: Route/Shortcuts aus app (kein Feature→app-Import). */
export interface NyxShell {
  sessionHash(sessionId: string, hostId?: string | null): string;
  registerShortcut(id: string, handler: (e: KeyboardEvent) => void): () => void;
}

/** Port: Freigabe-UI aus approvals (kein Feature→Feature-Import). */
export interface NyxApprovalsUi {
  renderCardDecision(props: { req: NyxApproval; onDecided: () => void }): ComponentChildren;
  renderQuestionForm(props: {
    questions: ToolQuestion[];
    busy: boolean;
    preselect?: boolean;
    oneTap?: boolean;
    onAnswer: (answers: Record<string, string>) => void;
    onReject: () => void;
  }): ComponentChildren;
}

/** Kopie aus app/windows/protocol.ts (EPIC-P112 T112.146): Fensterziel, wie die Fensterliste es fuehrt. */
export type PopoutTarget =
  | { kind: "session"; sessionId: string; hostId?: string }
  | { kind: "changes" | "files" | "report" | "forge" | "search" | "environment"; sessionId: string; hostId?: string }
  | { kind: "queue" }
  | { kind: "nyx" }
  | { kind: "tool"; page: "settings" | "media" | "analyse" | "pc" | "status" | "vault" | "swarms" | "fabric" | "automationen" | "statistics" | "terminal" | "releasenotes" | "pentest" | "mockups" | "netz" }
  | { kind: "graph"; sessionId: string; hostId?: string }
  | { kind: "file"; sessionId?: string; project?: string; path: string; hostId?: string }
  | { kind: "vault"; path?: string }
  | { kind: "browser"; sessionId: string; hostId?: string }
  | { kind: "device" }
  | { kind: "filetree" };

export type PopoutResult = "opened" | "focused" | "blocked";

export type NyxDetachProps = {
  target: PopoutTarget;
  label: string;
  onDetached?: () => void;
  class?: string;
};

export interface GalleryPort {
  replaceFrames(src: string, index: number, files: File[]): Promise<string>;
  importCompanion(file: File): Promise<import("../domain/companion.ts").Companion>;
  downloadCompanion(item: import("../domain/companion.ts").Companion): Promise<void>;
  read(): import("../domain/companion.ts").Gallery;
  save(value: import("../domain/companion.ts").Gallery): void;
  subscribe(listener: () => void): () => void;
}
