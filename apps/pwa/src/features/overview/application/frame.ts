import type { ComponentChildren } from "preact";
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
type PopoutTarget = Record<string, unknown> & { kind: string };
type FilesOpenRoot = { kind: "project"; path: string; label: string };

type OverviewVcsRailProps = {
  session: { id: string; hostId?: string | null; project?: string };
  name: string;
};

export type OverviewFrame = {
  useOpenWindows: () => Record<string, { id: string; target: PopoutTarget; lastSeen: number }>;
  targetKey: (target: PopoutTarget) => string;
  openFilesRoot: (detail: FilesOpenRoot) => void;
  renderVcsRail: (props: OverviewVcsRailProps) => ComponentChildren;
  /** EPIC-P114 T114.9: Skill-Vorschlag je Projekt, injiziert aus app/ (kein Feature→Feature-Import). */
  renderSkillSuggestions: (project: { path: string }) => ComponentChildren;
  api: OverviewClient;
  hashes: OverviewHashes;
  firstRun: OverviewFirstRun;
  shell: OverviewShell;
  /** Port: Anzeigezustand einer Session — die Regel besitzt session. */
  display: OverviewDisplay;
  prefs: OverviewPrefs;
  filter: OverviewFilterBus;
};
