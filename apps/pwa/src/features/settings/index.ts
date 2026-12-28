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
} from "./application/ports.ts";
import type { ComponentChildren, VNode } from "preact";
import { h } from "preact";
import type { SettingsFrame, SettingsWindowFrame } from "./application/frame.ts";
import { SettingsFrameContext } from "./application/frame-context.ts";
import { createLayoutRestore } from "./application/layout-restore.ts";
import { SettingsPage } from "./presentation/SettingsPage.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface SettingsFeatureDeps {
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
}

export interface SettingsFeature {
  SettingsPage: typeof SettingsPage;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: SettingsFrame;
}

export function createSettingsFeature(deps: SettingsFeatureDeps): SettingsFeature {
  const frame: SettingsFrame = {
    window: deps.window,
    api: deps.api,
    display: deps.display,
    appearance: deps.appearance,
    CompanionEditor: deps.CompanionEditor,
    theme: deps.theme,
    ui: deps.ui,
    keys: deps.keys,
    sound: deps.sound,
    pushDevice: deps.pushDevice,
    stt: deps.stt,
    copy: deps.copy,
    device: deps.device,
    tts: deps.tts,
    presets: deps.presets,
    layoutRestore: createLayoutRestore(),
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(SettingsFrameContext.Provider, { value: frame }, children) as VNode;
  return { SettingsPage, Provider, frame };
}
