/** P101 T101.11 — injizierte Fenster-/Shell-Callbacks für settings. */
export type PopoutTarget = Record<string, unknown> & { kind: string };
export type PopoutResult = "opened" | "focused" | "blocked";
export type WindowGeometry = { left: number; top: number; width: number; height: number };
export type Layout = "1" | "2v" | "3v" | "2h" | "1+2" | "2x2";
export type SidebarPreferences = { order: string[]; hidden: string[]; minimized: boolean };
export type SidebarEntry = {
  id: string;
  label: string;
  icon: string;
  page?: string;
  action?: string;
};

export type SettingsFrame = {
  openPopout: (target: PopoutTarget, drop?: undefined, placement?: WindowGeometry) => Promise<PopoutResult>;
  getOpenWindows: () => Record<string, { id: string; target: PopoutTarget; lastSeen: number }>;
  windowGeometry: (target: PopoutTarget) => WindowGeometry;
  parseWorkspace: (raw: string | null) => {
    layout: Layout;
    sizes?: { col?: number; row?: number; col2?: number };
  };
  tileFractions: (ws: {
    layout: Layout;
    sizes?: { col?: number; row?: number; col2?: number };
  }) => { col: number; row: number; col2: number };
  loadSidebar: () => SidebarPreferences;
  saveSidebar: (value: SidebarPreferences) => void;
  SIDEBAR_ENTRIES: readonly SidebarEntry[];
  SIDEBAR_KEY: string;
  parseSidebar: (raw: string | null) => SidebarPreferences;
  subscribeSidebar: (fn: () => void) => () => void;
};

let wired: SettingsFrame | null = null;

export function wireSettingsFrame(frame: SettingsFrame): void {
  if (wired) throw new Error("settings frame already wired");
  wired = frame;
}

function requireFrame(): SettingsFrame {
  if (!wired) throw new Error("settings frame not wired");
  return wired;
}

export function openPopout(
  target: PopoutTarget,
  drop?: undefined,
  placement?: WindowGeometry,
): Promise<PopoutResult> {
  return requireFrame().openPopout(target, drop, placement);
}
export function getOpenWindows() {
  return requireFrame().getOpenWindows();
}
export function windowGeometry(target: PopoutTarget) {
  return requireFrame().windowGeometry(target);
}
export function parseWorkspace(raw: string | null) {
  return requireFrame().parseWorkspace(raw);
}
export function tileFractions(ws: {
  layout: Layout;
  sizes?: { col?: number; row?: number; col2?: number };
}) {
  return requireFrame().tileFractions(ws);
}
export function loadSidebar() {
  return requireFrame().loadSidebar();
}
export function saveSidebar(value: SidebarPreferences) {
  requireFrame().saveSidebar(value);
}
export function sidebarEntries() {
  return requireFrame().SIDEBAR_ENTRIES;
}
export function subscribeSidebar(fn: () => void): () => void {
  return requireFrame().subscribeSidebar(fn);
}
export function sidebarKey() {
  return requireFrame().SIDEBAR_KEY;
}
export function parseSidebar(raw: string | null) {
  return requireFrame().parseSidebar(raw);
}
