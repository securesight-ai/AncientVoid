import type { ComponentChildren } from "preact";

type ToolPageId = "settings" | "media" | "analyse" | "pc" | "status" | "vault" | "swarms" | "fabric" | "automationen" | "statistics" | "terminal" | "releasenotes" | "pentest" | "mockups" | "netz";
import type {
  OverviewClient,
  OverviewDisplay,
  OverviewFirstRun,
  OverviewHashes,
  OverviewPrefs,
  OverviewShell,
} from "./ports.ts";
import type { OverviewFilterBus } from "./filter.ts";

/** P101 T101.11 — injizierte Fenster-Callbacks für overview. */
// Kopie aus app/windows/protocol.ts (EPIC-P112 T112.146): Fensterziel, wie die Fensterliste es fuehrt.
type PopoutTarget =
  | { kind: "session"; sessionId: string; hostId?: string }
  | { kind: "changes" | "files" | "report" | "forge" | "search" | "environment"; sessionId: string; hostId?: string }
  | { kind: "queue" }
  | { kind: "nyx" }
  | { kind: "chat" }
  | { kind: "tool"; page: ToolPageId }
  | { kind: "graph"; sessionId: string; hostId?: string }
  | { kind: "file"; sessionId?: string; project?: string; path: string; hostId?: string }
  | { kind: "vault"; path?: string }
  | { kind: "browser"; sessionId: string; hostId?: string }
  | { kind: "device" }
  | { kind: "filetree" }
  | { kind: "app"; appId: string };
type FilesOpenRoot = { kind: "project"; path: string; label: string };

type OverviewVcsRailProps = {
  session: { id: string; hostId?: string | null; project?: string };
  name: string;
};

export type OverviewFrame = {
  /** Der Arbeitsordner der Chat-Flaeche, wenn es sie gibt: deren Unterhaltungen bekommen eine eigene Gruppe. */
  chatProject?: () => string | null;
  useOpenWindows: () => Record<string, { id: string; target: PopoutTarget; lastSeen: number }>;
  /** EPIC-P128 T128.18: Nummer des anderen Bildschirms, auf dem eine Session zu sehen ist; Schlüssel `<host>:<id>`. */
  useSessionsElsewhere: () => ReadonlyMap<string, number>;
  targetKey: (target: PopoutTarget) => string;
  openFilesRoot: (detail: FilesOpenRoot) => void;
  renderVcsRail: (props: OverviewVcsRailProps) => ComponentChildren;
  /** EPIC-P114 T114.9: Skill-Vorschlag je Projekt, injiziert aus app/ (kein Feature→Feature-Import). */
  renderSkillSuggestions: (project: { path: string }) => ComponentChildren;
  /** EPIC-P132: Zeile des Projektgedächtnisses je Projekt, injiziert aus app/. */
  renderProjectMemory: (project: { path: string }) => ComponentChildren;
  api: OverviewClient;
  hashes: OverviewHashes;
  firstRun: OverviewFirstRun;
  shell: OverviewShell;
  /** Port: Anzeigezustand einer Session — die Regel besitzt session. */
  display: OverviewDisplay;
  prefs: OverviewPrefs;
  filter: OverviewFilterBus;
};
