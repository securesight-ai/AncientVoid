/** P101 T101.11 / T112.72 — injizierte Fenster-/Shell-/Store-Callbacks für settings. */
import type {
  AppearanceStore,
  CopyPort,
  DevicePort,
  PresetPort,
  PushDevicePort,
  SettingsClient,
  SoundPort,
  SttPort,
  ThemeStore,
  TtsPort,
  UiShell,
} from "./ports.ts";
import type { Appearance } from "../domain/appearance-math.ts";

export type PopoutTarget = Record<string, unknown> & { kind: string };
export type PopoutResult = "opened" | "focused" | "blocked";
export type WindowGeometry = { left: number; top: number; width: number; height: number };
export type Layout = "1" | "2v" | "3v" | "2h" | "1+2" | "2x2";
export type SidebarPreferences = { order: string[]; hidden: string[]; minimized: boolean };
type SidebarEntry = {
  id: string;
  label: string;
  icon: string;
  page?: string;
  action?: string;
};

export type SettingsWindowFrame = {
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

export type SettingsWired = {
  window: SettingsWindowFrame;
  api: SettingsClient;
  appearance: AppearanceStore;
  theme: ThemeStore;
  ui: UiShell;
  sound: SoundPort;
  pushDevice: PushDevicePort;
  stt: SttPort;
  copy: CopyPort;
  device: DevicePort;
  tts: TtsPort;
  presets: PresetPort;
};

let wired: SettingsWired | null = null;

export function wireSettingsFrame(next: SettingsWired): void {
  if (wired) throw new Error("settings frame already wired");
  wired = next;
}

export function resetSettingsFrame(): void {
  wired = null;
}

function requireFrame(): SettingsWired {
  if (!wired) throw new Error("settings frame not wired");
  return wired;
}

export function settingsApi(): SettingsClient {
  return requireFrame().api;
}

export function openPopout(
  target: PopoutTarget,
  drop?: undefined,
  placement?: WindowGeometry,
): Promise<PopoutResult> {
  return requireFrame().window.openPopout(target, drop, placement);
}
export function getOpenWindows() {
  return requireFrame().window.getOpenWindows();
}
export function windowGeometry(target: PopoutTarget) {
  return requireFrame().window.windowGeometry(target);
}
export function parseWorkspace(raw: string | null) {
  return requireFrame().window.parseWorkspace(raw);
}
export function tileFractions(ws: {
  layout: Layout;
  sizes?: { col?: number; row?: number; col2?: number };
}) {
  return requireFrame().window.tileFractions(ws);
}
export function loadSidebar() {
  return requireFrame().window.loadSidebar();
}
export function saveSidebar(value: SidebarPreferences) {
  requireFrame().window.saveSidebar(value);
}
export function sidebarEntries() {
  return requireFrame().window.SIDEBAR_ENTRIES;
}
export function subscribeSidebar(fn: () => void): () => void {
  return requireFrame().window.subscribeSidebar(fn);
}
export function sidebarKey() {
  return requireFrame().window.SIDEBAR_KEY;
}

export function getAppearance(): Appearance {
  return requireFrame().appearance.getAppearance();
}
export function setAppearance(next: Appearance): Appearance {
  return requireFrame().appearance.setAppearance(next);
}
export function subscribeAppearance(fn: (next: Appearance) => void): () => void {
  return requireFrame().appearance.subscribeAppearance(fn);
}
export function previewAppearance(a: Appearance): void {
  requireFrame().appearance.previewAppearance(a);
}

export function getTheme() {
  return requireFrame().theme.getTheme();
}
export function applyTheme(theme: Parameters<ThemeStore["applyTheme"]>[0]): void {
  requireFrame().theme.applyTheme(theme);
}
export function subscribeTheme(fn: Parameters<ThemeStore["subscribeTheme"]>[0]): () => void {
  return requireFrame().theme.subscribeTheme(fn);
}
export function themeKey(): string {
  return requireFrame().theme.THEME_KEY;
}

export function settingsUi(): UiShell {
  return requireFrame().ui;
}
export function settingsSound(): SoundPort {
  return requireFrame().sound;
}
export function settingsPushDevice(): PushDevicePort {
  return requireFrame().pushDevice;
}
export function settingsStt(): SttPort {
  return requireFrame().stt;
}
export function settingsCopy(): CopyPort {
  return requireFrame().copy;
}

export function settingsDevice(): DevicePort {
  return requireFrame().device;
}
export function settingsTts(): TtsPort {
  return requireFrame().tts;
}

export function settingsPresets(): PresetPort {
  return requireFrame().presets;
}
