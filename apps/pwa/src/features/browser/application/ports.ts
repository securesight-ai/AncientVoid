/** Port-Typen für browser (T112.81) — kein shared/api-Import. */
import type {
  BrowserAction,
  BrowserFeedbackInput,
  BrowserPick,
  BrowserStatus,
  BrowserTestCase,
  BrowserTestRun,
} from "@ancientvoid/contracts";

/** Kopie aus app/workspace/content.ts (EPIC-P112 T112.146): Kachelinhalt, wie das Raster ihn oeffnet. */
type OpenContent =
  | { kind: "page"; page: "new" | "approvals" | "settings" | "media" | "analyse" | "pc" | "status" | "vault" | "swarms" | "fabric" | "automationen" | "statistics" | "terminal" | "releasenotes" | "pentest" | "mockups" | "netz"; vaultFile?: string; vaultTab?: "wissen"; statTab?: "hosts" | "metriken" | "inferenz" | "evaluation"; hash?: string }
  | { kind: "session"; tab: "chat" | "verlauf" | "bericht" | "diff" | "graph" | "git" | "datei" | "forge" | "suche" | "code" | "umgebung"; file?: string; code?: { path: string; line: number | null }; seq?: number; seqAt?: number }
  | { kind: "file"; target: string; path: string; sha?: string }
  | { kind: "search" }
  | { kind: "browser" }
  | { kind: "devices" };

export type OpenContentRef = {
  sessionId: string;
  hostId?: string;
  content?: OpenContent;
};

/** Kopie aus app/windows/protocol.ts (EPIC-P112 T112.146): Fensterziel, wie die Fensterliste es fuehrt. */
export type PopoutTarget =
  | { kind: "session"; sessionId: string; hostId?: string }
  | { kind: "changes" | "files" | "report" | "forge" | "search" | "environment"; sessionId: string; hostId?: string }
  | { kind: "queue" }
  | { kind: "nyx" }
  | { kind: "chat" }
  | { kind: "tool"; page: "settings" | "media" | "analyse" | "pc" | "status" | "vault" | "swarms" | "fabric" | "automationen" | "statistics" | "terminal" | "releasenotes" | "pentest" | "mockups" | "netz" }
  | { kind: "graph"; sessionId: string; hostId?: string }
  | { kind: "file"; sessionId?: string; project?: string; path: string; hostId?: string }
  | { kind: "vault"; path?: string }
  | { kind: "browser"; sessionId: string; hostId?: string }
  | { kind: "device" }
  | { kind: "filetree" };

export type PopoutResult = "opened" | "focused" | "blocked";

export type BrowserHubStatus = {
  sessions: Array<{
    id: string;
    title?: string | null;
    project: string;
    hostId?: string;
  }>;
};

interface BrowserSourceRef {
  id: string;
  kind: "test";
  label: string;
  excerpt: string | null;
  hash: string | null;
}

/** Port: Hub-HTTP für den Browser-Arbeitsplatz (T112.81). */
export interface BrowserClient {
  browserStatus(id: string): Promise<BrowserStatus>;
  browserOpen(id: string, url?: string): Promise<BrowserStatus>;
  browserAction(id: string, action: BrowserAction): Promise<BrowserStatus>;
  browserClose(id: string): Promise<BrowserStatus>;
  browserFrame(id: string): Promise<string | null>;
  browserBlobUrl(path: string): Promise<string>;
  browserTests(id: string): Promise<{ runs: BrowserTestRun[] }>;
  browserRunTest(id: string, test: BrowserTestCase): Promise<BrowserTestRun>;
  browserAbortTest(id: string, runId: string): Promise<{ ok: boolean }>;
  browserPick(id: string, x: number, y: number): Promise<BrowserPick>;
  browserFeedbackPreview(
    id: string,
    input: BrowserFeedbackInput,
  ): Promise<{ prompt: string; screenshot: boolean }>;
  browserFeedbackSend(id: string, input: BrowserFeedbackInput): Promise<{ ok: boolean }>;
}

/** Port: Route/Layer/Quellen aus app (kein Feature→app-/shared-Import außer Allowlist). */
export interface BrowserShell {
  browserHash(sessionId: string, hostId?: string | null): string;
  onLayerOpen(cb: () => void): () => void;
  addSource(target: string, ref: BrowserSourceRef): void;
  /** EPIC-P119 T119.7: am Handy legt ⧉ den Browser als Fenster ab, nicht als Popout. */
  pinPhoneWindow(): void;
}
