import type { ComponentChild } from "preact";
import type { VaultClient, VaultDeviceStore } from "./ports.ts";

/** Kopie aus app/workspace/content.ts (EPIC-P112 T112.146): Kachelinhalt, wie das Raster ihn oeffnet. */
type OpenContent =
  | { kind: "page"; page: "new" | "approvals" | "settings" | "media" | "analyse" | "pc" | "status" | "vault" | "swarms" | "fabric" | "automationen" | "statistics" | "terminal" | "releasenotes" | "pentest" | "mockups" | "netz"; vaultFile?: string; vaultTab?: "wissen"; statTab?: "hosts" | "metriken" | "inferenz" | "evaluation"; hash?: string }
  | { kind: "session"; tab: "chat" | "verlauf" | "bericht" | "diff" | "graph" | "git" | "datei" | "forge" | "suche" | "code" | "umgebung"; file?: string; code?: { path: string; line: number | null }; seq?: number; seqAt?: number }
  | { kind: "file"; target: string; path: string; sha?: string }
  | { kind: "search" }
  | { kind: "browser" }
  | { kind: "devices" };

/** P101 T101.11/T101.15 — injizierte Fenster-/Shell-/Port-Callbacks für vault. */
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

export type VaultHashes = {
  pageVault: () => string;
  vaultFile: (path: string) => string;
  vaultKnowledge: () => string;
};

/** EPIC-P115 T115.5: der Weg zu einer Datei in der Obsidian-App auf diesem Gerät. */
export type ObsidianLink = { uri: string; vault: string };

export type VaultFrame = {
  openContent: (ref: OpenContentRef) => boolean;
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
  api: VaultClient;
  device: VaultDeviceStore;
  hashes: VaultHashes;
  renderFileViewer: (props: { path: string }) => ComponentChild;
  renderKnowledge: () => ComponentChild;
  copyText: (text: string) => Promise<boolean>;
  /** EPIC-P115 T115.5: der Link nach Obsidian für einen Notizen-Ordner (und optional eine Datei darin);
   *  null, wenn kein Eintrag dieses Geräts den Ordner zuordnet — die Notiz bleibt dann einfach hier. */
  useObsidianLink: (vaultRoot: string | null, path?: string) => ObsidianLink | null;
};
