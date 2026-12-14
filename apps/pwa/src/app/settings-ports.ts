/**
 * P112 T112.72 — Settings-Ports aus shared (Allowlist-Grenze); Zusammenbau aus main.
 */
import {
  pushSupport,
  readPrefs,
  subscribeThisDevice,
  unsubscribeThisDevice,
  writePrefs,
} from "../shared/push.ts";
import { applyShortcutHints, shortcutHintsOn } from "../shared/shortcut-hint.ts";
import {
  SOUND_OPTIONS,
  loadSoundSettings,
  saveSoundSettings,
  soundPlayer,
} from "../shared/audio.ts";
import type {
  PushDevicePort,
  SoundPort,
} from "../features/settings/application/ports.ts";

export function settingsSoundPort(): SoundPort {
  return {
    SOUND_OPTIONS,
    loadSoundSettings,
    saveSoundSettings,
    preview: (category, variant) => {
      soundPlayer.preview(category, variant);
    },
  };
}

export function settingsPushDevicePort(): PushDevicePort {
  return {
    pushSupport,
    readPrefs,
    writePrefs,
    subscribeThisDevice,
    unsubscribeThisDevice,
  };
}

export { applyShortcutHints, shortcutHintsOn };
