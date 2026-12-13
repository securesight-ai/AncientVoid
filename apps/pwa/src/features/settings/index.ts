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
} from "./application/ports.ts";
import {
  resetSettingsFrame,
  wireSettingsFrame,
  type SettingsWindowFrame,
} from "./application/frame.ts";
import { SettingsPage } from "./presentation/SettingsPage.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface SettingsFeatureDeps {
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
}

export interface SettingsFeature {
  SettingsPage: typeof SettingsPage;
}

export function createSettingsFeature(deps: SettingsFeatureDeps): SettingsFeature {
  resetSettingsFrame();
  wireSettingsFrame({
    window: deps.window,
    api: deps.api,
    appearance: deps.appearance,
    theme: deps.theme,
    ui: deps.ui,
    sound: deps.sound,
    pushDevice: deps.pushDevice,
    stt: deps.stt,
    copy: deps.copy,
    device: deps.device,
    tts: deps.tts,
    presets: deps.presets,
  });
  return { SettingsPage };
}
