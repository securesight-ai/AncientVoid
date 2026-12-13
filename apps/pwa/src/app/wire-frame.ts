/**
 * P101 T101.11 — Composition Root verdrahtet Feature-Frames
 * (Fenster/Shell-Callbacks). Features importieren nicht aus app/.
 */
import { h } from "preact";
import { wireAutomationsFrame } from "../features/automations/frame.ts";
import { wireBrowserFrame } from "../features/browser/frame.ts";
import { wireCodeFrame } from "../features/code/frame.ts";
import { wireCommandsFrame } from "../features/commands/frame.ts";
import { wireDevicesFrame } from "../features/devices/frame.ts";
import { wireFilesFrame } from "../features/files/frame.ts";
import { wireNewSessionFrame } from "../features/new-session/frame.ts";
import { wireNyxFrame } from "../features/nyx/frame.ts";
import { wireSessionFrame } from "../features/session/frame.ts";
import { createSettingsFeature } from "../features/settings/index.ts";
import { createSettingsHttpClient } from "../features/settings/infrastructure/api.ts";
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
import { applyShortcutHints, shortcutHintsOn } from "../shared/shortcut-hint.ts";
import {
  SOUND_OPTIONS,
  loadSoundSettings,
  saveSoundSettings,
  soundPlayer,
} from "../shared/audio.ts";
import {
  pushSupport,
  readPrefs,
  subscribeThisDevice,
  unsubscribeThisDevice,
  writePrefs,
} from "../shared/push.ts";
import { recordingSupported, sttStatus } from "../shared/local-stt.ts";
import { speechRecognitionSupported } from "../shared/speech.ts";
import {
  grund,
  liesstModus,
  modusHinweis,
  setzeModus,
  subscribeSttModus,
  waehlePfad,
} from "../shared/stt-mode.ts";
import {
  deviceStatusLines,
  gatherDeviceStatus,
} from "../features/settings/infrastructure/device-status.ts";
import { sendOrientationReport } from "../features/settings/infrastructure/device-report.ts";
import { lockOrientation } from "../features/settings/infrastructure/orientation-lock.ts";
import { checkedAgo, refreshTtsStatus, ttsPlayer } from "../features/settings/infrastructure/tts.ts";
import {
  defaultPreset,
  getPreset,
  parsePreset,
  setPreset,
  subscribePreset,
} from "../features/settings/infrastructure/presets.ts";
import { FileViewer } from "../features/files/FileViewer.tsx";
import { KnowledgePanel } from "../features/knowledge/KnowledgePanel.tsx";
import { createVaultFeature } from "../features/vault/index.ts";
import { createVaultHttpClient } from "../features/vault/infrastructure/api.ts";
import { createStatusFeature } from "../features/status/index.ts";
import { createStatusHttpClient } from "../features/status/infrastructure/api.ts";
import { createFabricFeature } from "../features/fabric/index.ts";
import { createFabricHttpClient } from "../features/fabric/infrastructure/api.ts";
import { createEvaluationFeature } from "../features/evaluation/index.ts";
import { createEvaluationHttpClient } from "../features/evaluation/infrastructure/api.ts";
import { setStatisticsEvaluationTab } from "../features/statistics/StatisticsPage.tsx";
import { createReleaseNotesFeature } from "../features/release-notes/index.ts";
import { createReleaseNotesHttpClient } from "../features/release-notes/infrastructure/api.ts";
import { Markdown } from "../shared/ui/index.ts";
import { createTeamFeature } from "../features/team/index.ts";
import { createTeamHttpClient } from "../features/team/infrastructure/api.ts";
import { createDesktopFeature } from "../features/desktop/index.ts";
import { createDesktopHttpClient } from "../features/desktop/infrastructure/api.ts";
import { createVcsFeature } from "../features/vcs/index.ts";
import { createVcsHttpClient } from "../features/vcs/infrastructure/api.ts";
import { createOverviewFeature } from "../features/overview/index.ts";
import { createOverviewHttpClient } from "../features/overview/infrastructure/api.ts";
import { initSeen, isUnseen, seenKey } from "../features/overview/infrastructure/seen.ts";
import {
  armFirstRun,
  dismissFirstSignal,
  firstSignalPending,
  subscribeFirstApproval,
} from "../features/overview/infrastructure/first-run.ts";
import { createComposerFeature } from "../features/composer/index.ts";
import { DiscoveryPane } from "../features/discovery/Discovery.tsx";
import { HandoverModal } from "../features/session/Handover.tsx";
import { CardDecision } from "../features/approvals/Approvals.tsx";
import { loadTail } from "../features/session/tail-cache.ts";
import { runProgress } from "../features/session/run-progress.ts";
import { AttachmentPicker } from "../features/attachments/Attachments.tsx";
import { requestAttach, ShelfGlyph, useShelfCount } from "../features/clipboard/ClipboardShelf.tsx";
import {
  jumpToSource,
  registerField,
  removeSource,
  sourcesBlock,
  touchField,
  useSources,
  type SourceRef,
} from "../features/session/session-deps.ts";
import { Button } from "../shared/ui/index.ts";
import { t } from "../shared/i18n/index.ts";
import { remoteHost } from "../shared/session/host.ts";
import { getHubStatus, publishHubStatus, subscribeHubStatus } from "./shell/hub-status.ts";
import { fileHash, forgeHash, gitHash, graphHash, pageHash, sessionHash, vaultFileHash, vaultKnowledgeHash } from "./route.ts";
import {
  SIDEBAR_ENTRIES,
  SIDEBAR_KEY,
  loadSidebar,
  parseSidebar,
  saveSidebar,
  subscribeSidebar,
} from "./shell/sidebar.ts";
import { requestFilesOpenPath, requestFilesOpenRoot } from "../features/files/open-requests.ts";
import { requestOverviewFilter } from "../features/overview/application/filter.ts";
import { requestCodeSearch } from "../features/session/code-search-request.ts";
import { DetachButton } from "./windows/DetachButton.tsx";
import { PhoneWindowMenuItem } from "./windows/PhoneWindows.tsx";
import { pointerOutside } from "./windows/drag.ts";
import { canDetach } from "./windows/DetachButton.tsx";
import {
  VIEW_LABEL,
  targetKey,
  viewKindOfTab,
  windowFor,
  type WindowTarget,
} from "./windows/protocol.ts";
import {
  getOpenWindows,
  openPopout,
  postWindowMessage,
  useOpenWindows,
  windowGeometry,
} from "./windows/windows.ts";
import { openWorkspaceContent } from "./workspace/open-content.ts";
import { parseWorkspace, tileFractions } from "./workspace/tiles.ts";
import type { TileRef } from "./workspace/tiles.ts";

const hub = {
  getHubStatus,
  publishHubStatus,
  subscribeHubStatus,
};

function asTileRef(ref: { sessionId: string; hostId?: string; content?: unknown }): TileRef {
  return ref as TileRef;
}

function asWindowTarget(target: Record<string, unknown> & { kind: string }): WindowTarget {
  return target as WindowTarget;
}

function ComposerShelfButton(props: { open: () => void }) {
  const shelfCount = useShelfCount();
  return h(
    Button,
    {
      icon: true,
      class: shelfCount > 0 ? "composer-shelf has-items" : "composer-shelf",
      "data-testid": "clipboard-open",
      onClick: props.open,
      "aria-label": shelfCount > 0 ? t("composer.shelf_open_n", { n: shelfCount }) : t("composer.shelf_empty"),
      title: shelfCount > 0 ? t("composer.shelf_tooltip", { n: shelfCount }) : t("composer.shelf_none"),
    },
    h(ShelfGlyph, {}),
    shelfCount > 0
      ? h("span", { class: "shelf-badge", "data-testid": "clipboard-count", "aria-hidden": "true" }, shelfCount > 9 ? "9+" : String(shelfCount))
      : null,
  );
}

let done = false;

export type WirePwaFrameOptions = {
  /** Vault-Kopieren: Ablage bleibt in main (shared/clipboard schon dort verdrahtet). */
  copyText: (text: string) => Promise<boolean>;
  /** Overview/Composer-Shell: aus main (api/shortcuts/clipboard schon dort verdrahtet). */
  registerShortcut: (id: string, handler: (e: KeyboardEvent) => void) => () => void;
  hostApi: (hostId: string | null | undefined) => unknown;
  openClipboardShelf: () => void;
};

/** Einmal vor dem ersten Feature-Render aufrufen. */
export function wirePwaFrame(opts: WirePwaFrameOptions): void {
  if (done) return;
  done = true;

  const openContent = (ref: { sessionId: string; hostId?: string; content?: unknown }) =>
    openWorkspaceContent(asTileRef(ref));
  const popout = (target: Record<string, unknown> & { kind: string }, drop?: { left: number; top: number }, placement?: Parameters<typeof openPopout>[2]) =>
    openPopout(asWindowTarget(target), drop, placement);
  const Detach = (props: {
    target: Record<string, unknown> & { kind: string };
    label: string;
    onDetached?: () => void;
    class?: string;
  }) =>
    h(DetachButton, {
      target: asWindowTarget(props.target),
      label: props.label,
      onDetached: props.onDetached,
      class: props.class,
    });

  const composer = createComposerFeature({
    shell: {
      registerField: (id, field) => registerField(id, field),
      touchField: (id) => touchField(id),
      registerShortcut: opts.registerShortcut,
      requestAttach,
      useSources: (target) => useSources(target) as ReturnType<typeof useSources>,
      jumpToSource: (source) => jumpToSource(source as SourceRef),
      removeSource,
      sourcesBlock: (sources) => sourcesBlock(sources as SourceRef[]),
      renderAttachmentPicker: (props) =>
        h(AttachmentPicker, {
          attachments: props.attachments as never,
          onChange: props.onChange as never,
          disabled: props.disabled,
        }),
      renderShelfButton: () => h(ComposerShelfButton, { open: opts.openClipboardShelf }),
    },
  });

  wireSessionFrame({
    openContent,
    openPopout: popout,
    postWindowMessage: (msg) => postWindowMessage(msg as Parameters<typeof postWindowMessage>[0]),
    useOpenWindows,
    windowFor: (registry, target) =>
      windowFor(registry as Parameters<typeof windowFor>[0], asWindowTarget(target)) ?? undefined,
    viewKindOfTab,
    viewLabel: VIEW_LABEL,
    DetachButton: Detach,
    PhoneWindowMenuItem: (props) => h(PhoneWindowMenuItem, props),
    openFilesPath: requestFilesOpenPath,
    sessionHash,
    fileHash,
    composer: {
      Composer: (props) => h(composer.Composer, props as never),
      leseVerlauf: composer.leseVerlauf,
      verlaufAuffrischen: (sessionId, ereignisse) =>
        composer.verlaufAuffrischen(sessionId, ereignisse as never),
      verlaufErweitern: composer.verlaufErweitern,
    },
    ...hub,
  });

  wireFilesFrame({
    openContent,
    openPopout: popout,
    canDetach,
    pointerOutside,
    getHubStatus: hub.getHubStatus,
    subscribeHubStatus: hub.subscribeHubStatus,
  });

  createVaultFeature({
    api: createVaultHttpClient(),
    openContent,
    openPopout: popout,
    hashes: {
      pageVault: () => pageHash("vault"),
      vaultFile: vaultFileHash,
      vaultKnowledge: vaultKnowledgeHash,
    },
    renderFileViewer: (props) => h(FileViewer, { compact: true, target: "vault=1", path: props.path }),
    renderKnowledge: () => h(KnowledgePanel, {}),
    copyText: opts.copyText,
  });
  createStatusFeature({ api: createStatusHttpClient() });
  createFabricFeature({ api: createFabricHttpClient() });
  const evaluation = createEvaluationFeature({
    api: createEvaluationHttpClient(),
    shell: { sessionHash },
  });
  setStatisticsEvaluationTab(() => h(evaluation.EvaluationPage, {}));
  createReleaseNotesFeature({
    api: createReleaseNotesHttpClient(),
    renderMarkdown: (props) => h(Markdown, props),
  });
  createTeamFeature({ api: createTeamHttpClient() });
  createDesktopFeature({ api: createDesktopHttpClient() });
  const vcs = createVcsFeature({
    api: createVcsHttpClient(),
    hashes: { forge: forgeHash, git: gitHash },
  });
  wireBrowserFrame({
    openContent,
    openPopout: popout,
    getHubStatus: hub.getHubStatus,
    subscribeHubStatus: hub.subscribeHubStatus,
  });
  wireDevicesFrame({
    openPopout: popout,
    getHubStatus: hub.getHubStatus,
    subscribeHubStatus: hub.subscribeHubStatus,
  });
  wireNyxFrame({ openPopout: popout, DetachButton: Detach });
  wireCodeFrame({ openContent });
  wireCommandsFrame({
    openContent,
    setOverviewFilter: requestOverviewFilter,
    requestCodeSearch,
  });
  wireAutomationsFrame({
    getHubStatus: hub.getHubStatus,
    subscribeHubStatus: hub.subscribeHubStatus,
  });
  wireNewSessionFrame({
    getHubStatus: hub.getHubStatus,
    subscribeHubStatus: hub.subscribeHubStatus,
    composer: {
      Composer: (props) => h(composer.Composer, props as never),
      SkillPicker: (props) => h(composer.SkillPicker, props as never),
      createHttpClient: composer.createHttpClient,
      loadSelectedWorkflow: composer.loadSelectedWorkflow,
      rememberedSkill: composer.rememberedSkill,
    },
  });
  createOverviewFeature({
    api: createOverviewHttpClient(),
    hashes: {
      graph: graphHash,
      session: sessionHash,
    },
    firstRun: {
      arm: armFirstRun,
      dismissSignal: dismissFirstSignal,
      signalPending: firstSignalPending,
      subscribe: subscribeFirstApproval,
    },
    shell: {
      registerField: () => {
        throw new Error("overview registerField not bound — App muss bindOverviewRegisterField aufrufen");
      },
      registerShortcut: opts.registerShortcut,
      seen: { key: seenKey, init: initSeen, isUnseen },
      sessionPlan: (session) => {
        const tail = loadTail(remoteHost(session.hostId) ?? "local", session.id);
        if (!tail || (tail.events.at(-1)?.seq ?? 0) < session.lastSeq) return null;
        const progress = runProgress(tail.events, session.status);
        return progress && progress.source === "todos" && progress.total > 0
          ? { done: progress.done, total: progress.total }
          : null;
      },
      renderDiscovery: (props) => h(DiscoveryPane, { onOpen: props.onOpen as never }),
      renderHandover: (props) =>
        h(HandoverModal, {
          session: props.session as never,
          api: opts.hostApi(props.session.hostId) as never,
          onClose: props.onClose,
          onHandedOver: props.onHandedOver as never,
        }),
      renderCardDecision: (props) => h(CardDecision, { req: props.req as never, onDecided: props.onDecided }),
    },
    frame: {
      useOpenWindows,
      targetKey: (t) => targetKey(asWindowTarget(t)),
      openFilesRoot: requestFilesOpenRoot,
      renderVcsRail: (props) => h(vcs.VcsRail, props),
    },
  });
  createSettingsFeature({
    window: {
      openPopout: popout,
      getOpenWindows,
      windowGeometry: (t) => windowGeometry(asWindowTarget(t)),
      parseWorkspace: (raw) => parseWorkspace(raw),
      tileFractions: (ws) => tileFractions(ws as Parameters<typeof tileFractions>[0]),
      loadSidebar,
      saveSidebar,
      SIDEBAR_ENTRIES: SIDEBAR_ENTRIES.map((e) => ({
        id: e.id,
        label: e.label,
        icon: e.icon,
        ...(e.page ? { page: e.page } : {}),
        ...(e.action ? { action: e.action } : {}),
      })),
      SIDEBAR_KEY,
      parseSidebar,
      subscribeSidebar,
    },
    api: createSettingsHttpClient(),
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
      shortcutHintsOn,
      applyShortcutHints,
      pinchZoomAllowed,
      applyPinchZoom,
    },
    sound: {
      SOUND_OPTIONS,
      loadSoundSettings,
      saveSoundSettings,
      preview: (category, variant) => {
        soundPlayer.preview(category, variant);
      },
    },
    pushDevice: {
      pushSupport,
      readPrefs,
      writePrefs,
      subscribeThisDevice,
      unsubscribeThisDevice,
    },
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
        sendOrientationReport(how as Parameters<typeof sendOrientationReport>[0], detail, status as Parameters<typeof sendOrientationReport>[2]),
      lockOrientation,
    },
    tts: {
      checkedAgo,
      refreshTtsStatus,
      ttsPlayer,
    },
    presets: {
      defaultPreset,
      getPreset,
      parsePreset,
      setPreset: (p) => setPreset(p as Parameters<typeof setPreset>[0]),
      subscribePreset,
    },
  });
}
