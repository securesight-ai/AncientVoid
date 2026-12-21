/**
 * P112 T112.72 — Settings-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 * Shared-Technik (Sound/Push/Hints) kommt als Ports aus main.
 */
import {
  getAppearance,
  setAppearance,
  subscribeAppearance,
  previewAppearance,
} from "./appearance.ts";
import { applyTheme, getTheme, subscribeTheme, THEME_KEY } from "./theme.ts";
import {
  SCALE_MAX,
  SCALE_MIN,
  SCALE_STEP,
  applyCtxMotion,
  ctxMotionOn,
  getScale,
  setScale,
  subscribeScale,
} from "./ui-scale.ts";
import { applyDepth3d, depth3dOn, subscribeDepth3d } from "./depth3d.ts";
import { applyPinchZoom, pinchZoomAllowed } from "./zoom.ts";
import { createSettingsFeature } from "../features/settings/index.ts";
import { sessionDisplay } from "../features/session/domain/display-state.ts";
import { createSettingsHttpClient } from "../features/settings/infrastructure/api.ts";
import type {
  PushDevicePort,
  SoundPort,
} from "../features/settings/application/ports.ts";
import {
  deviceStatusLines,
  gatherDeviceStatus,
} from "../features/settings/infrastructure/device-status.ts";
import { sendOrientationReport } from "../features/settings/infrastructure/device-report.ts";
import { lockOrientation } from "../features/settings/infrastructure/orientation-lock.ts";
import { checkedAgo, createTtsService } from "../features/settings/infrastructure/tts.ts";
import { defaultPreset, parsePreset } from "../features/settings/infrastructure/presets.ts";
import { presets } from "./presets.ts";
import {
  grund,
  liesstModus,
  modusHinweis,
  setzeModus,
  subscribeSttModus,
  waehlePfad,
} from "../features/settings/infrastructure/stt-mode.ts";
import {
  recordingSupported,
  speechRecognitionSupported,
  createSttStatus,
} from "../features/settings/infrastructure/stt-support.ts";
import {
  SIDEBAR_ENTRIES,
  SIDEBAR_KEY,
  loadSidebar,
  parseSidebar,
  saveSidebar,
  subscribeSidebar,
} from "./shell/sidebar.ts";
import {
  getOpenWindows,
  openPopout,
  windowGeometry,
} from "./windows/windows.ts";
import { parseWorkspace, tileFractions } from "./workspace/tiles.ts";
import type { WindowTarget } from "./windows/protocol.ts";
import { appHttp } from "../shared/session/http.ts";

export type WireSettingsOpts = {
  openPopout: (
    target: Record<string, unknown> & { kind: string },
    drop?: { left: number; top: number },
    placement?: Parameters<typeof openPopout>[2],
  ) => ReturnType<typeof openPopout>;
  asWindowTarget: (target: Record<string, unknown> & { kind: string }) => WindowTarget;
  copyText: (text: string) => Promise<boolean>;
  settingsSound: SoundPort;
  settingsPushDevice: PushDevicePort;
  shortcutHintsOn: () => boolean;
  applyShortcutHints: (on: boolean) => void;
};

export function wireSettingsFeature(opts: WireSettingsOpts): ReturnType<typeof createSettingsFeature> {
  const { refreshTtsStatus, ttsPlayer } = createTtsService(appHttp);
  const sttStatus = createSttStatus(appHttp);
  return createSettingsFeature({
    window: {
      openPopout: opts.openPopout,
      getOpenWindows,
      windowGeometry: (t) => windowGeometry(opts.asWindowTarget(t)),
      parseWorkspace: (raw) => parseWorkspace(raw),
      tileFractions: (ws) => tileFractions(ws as Parameters<typeof tileFractions>[0]),
      loadSidebar,
      saveSidebar,
      SIDEBAR_ENTRIES: SIDEBAR_ENTRIES.map((e) => ({
        id: e.id,
        label: e.label,
        icon: e.icon,
        ...(e.page ? { page: e.page } : {}),
      })),
      SIDEBAR_KEY,
      parseSidebar,
      subscribeSidebar,
    },
    api: createSettingsHttpClient(appHttp),
    display: sessionDisplay,
    appearance: { getAppearance, setAppearance, subscribeAppearance, previewAppearance },
    theme: { THEME_KEY, getTheme, applyTheme, subscribeTheme },
    ui: {
      SCALE_MIN,
      SCALE_MAX,
      SCALE_STEP,
      getScale,
      setScale,
      subscribeScale,
      ctxMotionOn,
      applyCtxMotion,
      depth3dOn,
      applyDepth3d,
      subscribeDepth3d,
      shortcutHintsOn: opts.shortcutHintsOn,
      applyShortcutHints: opts.applyShortcutHints,
      pinchZoomAllowed,
      applyPinchZoom,
    },
    sound: opts.settingsSound,
    pushDevice: opts.settingsPushDevice,
    stt: {
      liesstModus,
      setzeModus,
      subscribeSttModus,
      waehlePfad,
      grund,
      modusHinweis,
      recordingSupported,
      speechRecognitionSupported,
      sttStatus,
    },
    copy: { copyText: opts.copyText },
    device: {
      gatherDeviceStatus,
      deviceStatusLines: (status) => deviceStatusLines(status as Parameters<typeof deviceStatusLines>[0]),
      sendOrientationReport: (how, detail, status) =>
        sendOrientationReport(
          appHttp.token,
          how as Parameters<typeof sendOrientationReport>[1],
          detail,
          status as Parameters<typeof sendOrientationReport>[3],
        ),
      lockOrientation,
    },
    tts: {
      checkedAgo,
      refreshTtsStatus,
      ttsPlayer,
    },
    presets: {
      defaultPreset,
      getPreset: presets.getPreset,
      parsePreset,
      setPreset: (p) => presets.setPreset(p as Parameters<typeof presets.setPreset>[0]),
      subscribePreset: presets.subscribePreset,
    },
  });
}
