/** P101 T101.11 / T112.72 — injizierte Fenster-/Shell-/Store-Callbacks für settings. */
import type {
  AppearanceStore,
  CopyPort,
  DevicePort,
  PresetPort,
  PushDevicePort,
  SettingsClient,
  SettingsDisplay,
  SoundPort,
  SttPort,
  ThemeStore,
  TtsPort,
  UiShell,
  SettingsKeys,
  SettingsWindowTarget,
} from "./ports.ts";
import type { LayoutRestoreBus } from "./layout-restore.ts";

type PopoutResult = "opened" | "focused" | "blocked";
type WindowGeometry = { left: number; top: number; width: number; height: number };
type Layout = "1" | "2v" | "3v" | "2h" | "1+2" | "2x2";
type SidebarPreferences = { order: string[]; hidden: string[]; minimized: boolean };
type SidebarEntry = {
  id: string;
  label: string;
  icon: string;
  page?: string;
  action?: string;
};

export type SettingsWindowFrame = {
  openPopout: (target: SettingsWindowTarget, drop?: undefined, placement?: WindowGeometry) => Promise<PopoutResult>;
  getOpenWindows: () => Record<string, { id: string; target: SettingsWindowTarget; lastSeen: number }>;
  windowGeometry: (target: SettingsWindowTarget) => WindowGeometry;
  /** Layout dieses Bildschirms, wie es gespeichert ist. */
  readWorkspace: () => {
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
  defaultSidebar: (minimized: boolean) => SidebarPreferences;
  subscribeSidebar: (fn: () => void) => () => void;
};

export type SettingsFrame = {
  window: SettingsWindowFrame;
  api: SettingsClient;
  /** Port: Anzeigezustand einer Session — die Regel besitzt session. */
  display: SettingsDisplay;
  appearance: AppearanceStore;
  CompanionEditor: () => import("preact").ComponentChildren;
  theme: ThemeStore;
  ui: UiShell;
  keys: SettingsKeys;
  sound: SoundPort;
  pushDevice: PushDevicePort;
  stt: SttPort;
  copy: CopyPort;
  device: DevicePort;
  tts: TtsPort;
  presets: PresetPort;
  /** Gespeichertes Layout wiederherstellen: Anfragen der Einstellungen an den Arbeitsplatz. */
  layoutRestore: LayoutRestoreBus;
};
