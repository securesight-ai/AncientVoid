import { CompanionEditor } from "../features/nyx/presentation/CompanionEditor.tsx";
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
import { applyTheme, applyThemePreference, getTheme, getThemePreference, subscribeTheme, THEME_KEY } from "./theme.ts";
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
import { applyBackdrop, backdropOn, subscribeBackdrop } from "./backdrop.ts";
import { applyEdgeHide, edgeHideOn, subscribeEdgeHide } from "./edge-hide.ts";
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
  inSidebar,
  SIDEBAR_KEY,
  loadSidebar,
  defaultSidebar,
  saveSidebar,
  subscribeSidebar,
} from "./shell/sidebar.ts";
import {
  getPanelWindows,
  openPopout,
  windowGeometry,
} from "./windows/windows.ts";
import { deskNo, readDesk } from "./desks/desks.ts";
import { tileFractions } from "./workspace/tiles.ts";
import type { WindowTarget } from "./windows/protocol.ts";
import { appHttp } from "../shared/session/http.ts";
import { applyKeyBadges, keyBadges } from "./key-badges.ts";
import { resetLearned } from "./key-learning.ts";
import { applyShortcutHints, applySpeechHints, hintParts, keysUsable, shortcutHintsOn, speechHintsOn } from "./shortcut-hint.ts";

export type WireSettingsOpts = {
  openPopout: (
    target: WindowTarget,
    drop?: { left: number; top: number },
    placement?: Parameters<typeof openPopout>[2],
  ) => ReturnType<typeof openPopout>;
  copyText: (text: string) => Promise<boolean>;
  settingsSound: SoundPort;
  settingsPushDevice: PushDevicePort;
};

export function wireSettingsFeature(opts: WireSettingsOpts): ReturnType<typeof createSettingsFeature> {
  const { refreshTtsStatus, ttsPlayer } = createTtsService(appHttp);
  const sttStatus = createSttStatus(appHttp);
  return createSettingsFeature({
    CompanionEditor,
    window: {
      openPopout: opts.openPopout,
      getOpenWindows: () => getPanelWindows(),
      windowGeometry,
      readWorkspace: () => readDesk(localStorage, deskNo()),
      tileFractions,
      loadSidebar,
      saveSidebar,
      // Die System-Seiten stehen unter „System“, nicht einzeln in der Leiste (sidebar.ts).
      SIDEBAR_ENTRIES: SIDEBAR_ENTRIES.filter((e) => inSidebar(e.id)).map((e) => ({
        id: e.id,
        label: e.label,
        icon: e.icon,
        ...(e.page ? { page: e.page } : {}),
      })),
      SIDEBAR_KEY,
      defaultSidebar,
      subscribeSidebar,
    },
    api: createSettingsHttpClient(appHttp),
    display: sessionDisplay,
    appearance: { getAppearance, setAppearance, subscribeAppearance, previewAppearance },
    theme: { THEME_KEY, getTheme, getThemePreference, applyThemePreference, applyTheme, subscribeTheme },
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
      backdropOn,
      applyBackdrop,
      subscribeBackdrop,
      edgeHideOn,
      applyEdgeHide,
      subscribeEdgeHide,
      pinchZoomAllowed,
      applyPinchZoom,
    },
    keys: {
      hintsOn: shortcutHintsOn,
      applyHints: applyShortcutHints,
      speechOn: speechHintsOn,
      applySpeech: applySpeechHints,
      usable: keysUsable,
      badges: keyBadges,
      applyBadges: applyKeyBadges,
      example: () => hintParts("sessions.open"),
      reset: resetLearned,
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
      deviceStatusLines,
      sendOrientationReport: (how, detail, status) =>
        sendOrientationReport(
          appHttp.token,
          how,
          detail,
          status,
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
      setPreset: presets.setPreset,
      subscribePreset: presets.subscribePreset,
    },
  });
}
