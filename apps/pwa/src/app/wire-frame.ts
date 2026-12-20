/**
 * P101 T101.11 — Composition Root verdrahtet Feature-Frames
 * (Fenster/Shell-Callbacks). Features importieren nicht aus app/.
 */
import { h } from "preact";
import { wireAutomationsFeature } from "./wire-automations.ts";
import { wirePageFeatures } from "./wire-pages.ts";
import { wireSessionKits } from "./wire-session-kits.ts";
import { wireDevicesFeature } from "./wire-devices.ts";
import { wireSearchFeature } from "./wire-search.ts";
import { wireNotificationsFeature } from "./wire-notifications.ts";
import { wireFilesFeature } from "./wire-files.ts";
import { wireNewSessionFeature } from "./wire-new-session.ts";
import { wireBrowserFeature } from "./wire-browser.ts";
import { providerCollector, type FrameProvider } from "./frame-providers.ts";
import { wireApprovalsFeature } from "./wire-approvals.ts";
import { wireCodeFeature } from "./wire-code.ts";
import { wireCommandsFeature } from "./wire-commands.ts";
import { wireNyxFeature } from "./wire-nyx.ts";
import { wireSkillSuggestions } from "./wire-skill-suggestions.ts";
import { createSessionFeature } from "../features/session/index.ts";
import type {
  PushDevicePort,
  SoundPort,
} from "../features/settings/application/ports.ts";
import { wireSettingsFeature } from "./wire-settings.ts";
import { FileViewer } from "../features/files/presentation/FileViewer.tsx";
import { wireKnowledgeFeature } from "./wire-knowledge.ts";
import { createVaultFeature } from "../features/vault/index.ts";
import { createVaultHttpClient } from "../features/vault/infrastructure/api.ts";
import { createStatusFeature } from "../features/status/index.ts";
import { createStatusHttpClient } from "../features/status/infrastructure/api.ts";
import { createFabricFeature } from "../features/fabric/index.ts";
import { createFabricHttpClient } from "../features/fabric/infrastructure/api.ts";
import { createEvaluationFeature } from "../features/evaluation/index.ts";
import { createEvaluationHttpClient } from "../features/evaluation/infrastructure/api.ts";
import { setStatisticsEvaluationTab } from "./wire-statistics.ts";
import { createReleaseNotesFeature } from "../features/release-notes/index.ts";
import { createReleaseNotesHttpClient } from "../features/release-notes/infrastructure/api.ts";
import { Markdown } from "../shared/ui/index.ts";
import { createFleetFeature } from "../features/fleet/index.ts";
import { createFleetHttpClient } from "../features/fleet/infrastructure/api.ts";
import { createPentestFeature } from "../features/pentest/index.ts";
import { createPentestHttpClient } from "../features/pentest/infrastructure/api.ts";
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
import { HandoverModal, type HandoverApi } from "../features/session/presentation/Handover.tsx";
import { LeadHandoverModal } from "../features/session/presentation/LeadHandover.tsx";
import { loadTail } from "../features/session/infrastructure/tail-cache.ts";
import { runProgress } from "../features/session/domain/run-progress.ts";
import { wireAttachmentsFeature } from "./wire-attachments.ts";
import { wireDiscoveryFeature } from "./wire-discovery.ts";
import { wireForgeFeature } from "./wire-forge.ts";
import { wireSwarmFeature } from "./wire-swarm.ts";
import { createClipboardFeature } from "../features/clipboard/index.ts";
import type { ClipboardCopyPort, ClipboardShelfPort } from "../features/clipboard/application/ports.ts";
import { wireSttFeature } from "./wire-stt.ts";
import { jumpToSource, removeSource, sourcesBlock, useSources, type SourceRef } from "./sources.ts";
import { registerField, touchField } from "./command-context.ts";
import { Button } from "../shared/ui/index.ts";
import { remoteHost } from "../shared/session/host.ts";
import { getHubStatus, publishHubStatus, subscribeHubStatus } from "./shell/hub-status.ts";
import { fileHash, forgeHash, gitHash, graphHash, pageHash, sessionHash, vaultFileHash, vaultKnowledgeHash } from "./route.ts";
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
import type { TileRef } from "./workspace/tiles.ts";
import { wireAccessFeature } from "./wire-access.ts";
import { tApp } from "./i18n.ts";
import { appHttp } from "../shared/session/http.ts";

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

let wired: { Providers: FrameProvider } | null = null;

export type WirePwaFrameOptions = {
  /** Vault-Kopieren: Ablage bleibt in main (shared/clipboard schon dort verdrahtet). */
  copyText: (text: string) => Promise<boolean>;
  /** Access-Pfad kopieren (Origin „eintrag“); Clipboard bleibt in main (T112.74). */
  accessCopyPath: (text: string) => Promise<boolean>;
  /** Discovery-ID kopieren (Origin „kennung“); Clipboard bleibt in main (T112.80). */
  discoveryCopyId: (text: string) => Promise<boolean>;
  /** Overview/Composer-Shell: aus main (api/shortcuts/clipboard schon dort verdrahtet). */
  registerShortcut: (id: string, handler: (e: KeyboardEvent) => void) => () => void;
  /** Übergabe-Modal aus der Übersicht: die Session-HTTP des Hosts (app/api.ts). */
  hostApi: (hostId: string | null | undefined) => HandoverApi;
  openClipboardShelf: () => void;
  /** Clipboard-Ports: shelf/copy aus main (shared-Kante); paste/recognize hier aus stt. */
  clipboard: {
    shelf: ClipboardShelfPort;
    copy: ClipboardCopyPort;
  };
  /** Settings-Ports: shared-Technik bleibt in main (Allowlist-Grenze, T112.72). */
  settingsSound: SoundPort & { playCategory: (category: "error" | "action" | "done" | "info") => unknown };
  settingsPushDevice: PushDevicePort;
  shortcutHintsOn: () => boolean;
  applyShortcutHints: (on: boolean) => void;
};

/** Einmal vor dem ersten Feature-Render aufrufen. */
export function wirePwaFrame(opts: WirePwaFrameOptions): { Providers: FrameProvider } {
  if (wired) return wired;
  const { use, compose } = providerCollector();
  const search = use(wireSearchFeature());
  const { KnowledgePanel } = use(wireKnowledgeFeature());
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

  const stt = use(wireSttFeature({ push: (text, origin) => opts.clipboard.shelf.pushShelf(text, origin as never) }));
  const clipboard = use(createClipboardFeature({
    ...opts.clipboard,
    paste: stt,
    recognize: stt,
  }));
  const attachments = use(wireAttachmentsFeature());
  const discovery = use(wireDiscoveryFeature({ copyId: opts.discoveryCopyId }));
  const approvals = use(wireApprovalsFeature());

  function ComposerShelfButton(props: { open: () => void }) {
    const shelfCount = clipboard.useShelfCount();
    return h(
      Button,
      {
        icon: true,
        class: shelfCount > 0 ? "composer-shelf has-items" : "composer-shelf",
        "data-testid": "clipboard-open",
        onClick: props.open,
        "aria-label": shelfCount > 0 ? tApp("app.shelf_open_n", { n: shelfCount }) : tApp("app.shelf_empty"),
        title: shelfCount > 0 ? tApp("app.shelf_tooltip", { n: shelfCount }) : tApp("app.shelf_none"),
      },
      h(clipboard.ShelfGlyph, {}),
      shelfCount > 0
        ? h("span", { class: "shelf-badge", "data-testid": "clipboard-count", "aria-hidden": "true" }, shelfCount > 9 ? "9+" : String(shelfCount))
        : null,
    );
  }

  const composer = use(createComposerFeature({
    http: appHttp,
    shell: {
      registerField: (id, field) => registerField(id, field),
      touchField: (id) => touchField(id),
      registerShortcut: opts.registerShortcut,
      requestAttach: clipboard.requestAttach,
      useSources: (target) => useSources(target) as ReturnType<typeof useSources>,
      jumpToSource: (source) => jumpToSource(source as SourceRef),
      removeSource,
      sourcesBlock: (sources) => sourcesBlock(sources as SourceRef[]),
      renderAttachmentPicker: (props) =>
        h(attachments.AttachmentPicker, {
          attachments: props.attachments as never,
          onChange: props.onChange as never,
          disabled: props.disabled,
          hostId: props.hostId,
        }),
      renderShelfButton: () => h(ComposerShelfButton, { open: opts.openClipboardShelf }),
    },
  }));

  const code = use(wireCodeFeature({ openContent }));
  const forge = use(wireForgeFeature());
  use(wireSwarmFeature());

  const files = use(wireFilesFeature({
    openContent,
    openPopout: popout,
    canDetach,
    pointerOutside,
    getHubStatus: hub.getHubStatus,
    subscribeHubStatus: hub.subscribeHubStatus,
  }));

  const session = use(createSessionFeature({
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
    openFilesPath: files.requestOpenPath,
    sessionHash,
    fileHash,
    composer: {
      Composer: (props) => h(composer.Composer, props as never),
      leseVerlauf: composer.leseVerlauf,
      verlaufAuffrischen: (sessionId, ereignisse) =>
        composer.verlaufAuffrischen(sessionId, ereignisse as never),
      verlaufErweitern: composer.verlaufErweitern,
    },
    attachments: {
      renderChips: (props) => h(attachments.AttachmentChips, props),
      renderLightbox: (props) => h(attachments.LightboxShell, props),
    },
    code: {
      CodePane: (props) => h(code.CodePane, props),
    },
    forge: { ForgePanel: (props) => h(forge.ForgePanel, props) },
    search: { SearchPane: (props) => h(search.SearchPane, props) },
    ...wireSessionKits(use),
    approvals: {
      ApprovalCard: (props) =>
        h(approvals.ApprovalCard, {
          req: props.req as never,
          onDecided: props.onDecided,
          api: props.api as never,
        }),
    },
    ...hub,
  }));

  use(createVaultFeature({
    api: createVaultHttpClient(appHttp),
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
  }));
  use(createStatusFeature({ api: createStatusHttpClient(appHttp) }));
  use(createFabricFeature({ api: createFabricHttpClient(appHttp) }));
  const evaluation = use(createEvaluationFeature({
    api: createEvaluationHttpClient(appHttp),
    shell: { sessionHash },
  }));
  setStatisticsEvaluationTab(() => h(evaluation.EvaluationPage, {}));
  use(createReleaseNotesFeature({
    api: createReleaseNotesHttpClient(appHttp),
    renderMarkdown: (props) => h(Markdown, props),
  }));
  use(createFleetFeature({ api: createFleetHttpClient(appHttp) }));
  use(createPentestFeature({ api: createPentestHttpClient(appHttp) }));
  use(createTeamFeature({ api: createTeamHttpClient(appHttp) }));
  use(wireAccessFeature({ copyPath: opts.accessCopyPath }));
  use(createDesktopFeature({ api: createDesktopHttpClient(appHttp) }));
  const vcs = use(createVcsFeature({
    api: createVcsHttpClient(appHttp),
    hashes: { forge: forgeHash, git: gitHash },
  }));
  use(wireBrowserFeature({
    openContent,
    openPopout: popout,
    getHubStatus: hub.getHubStatus,
    subscribeHubStatus: hub.subscribeHubStatus,
  }));
  const skillSuggestions = wireSkillSuggestions(use);
  use(wireNotificationsFeature({ sound: opts.settingsSound, registerShortcut: opts.registerShortcut }));
  use(wireDevicesFeature({ openPopout: popout, getHubStatus: hub.getHubStatus }));
  use(wireNyxFeature({
    registerShortcut: opts.registerShortcut,
    sessionHash,
    openPopout: popout,
    DetachButton: (props) => Detach(props),
    approvals,
  }));
  use(wireCommandsFeature({
    openContent,
    setOverviewFilter: (filter) => overview.setFilter(filter),
    requestCodeSearch: session.requestCodeSearch,
    statusNotes: session.statusNotes,
  }));
  wirePageFeatures(use);
  use(wireAutomationsFeature({ getHubStatus: hub.getHubStatus, subscribeHubStatus: hub.subscribeHubStatus }));
  use(wireNewSessionFeature({
    takeHandOver: session.frame.device.takeHandOver,
    getHubStatus: hub.getHubStatus,
    subscribeHubStatus: hub.subscribeHubStatus,
    composer: {
      Composer: (props) => h(composer.Composer, props as never),
      SkillPicker: (props) => h(composer.SkillPicker, props as never),
      createHttpClient: composer.createHttpClient,
      loadSelectedWorkflow: composer.loadSelectedWorkflow,
      rememberedSkill: composer.rememberedSkill,
    },
  }));
  const overview = use(createOverviewFeature({
    api: createOverviewHttpClient(appHttp),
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
      registerField: (id, field) => registerField(id as "session_filter", field),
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
      renderDiscovery: (props) => h(discovery.DiscoveryPane, { onOpen: props.onOpen as never }),
      renderHandover: (props) =>
        h(HandoverModal, {
          session: props.session as never,
          api: opts.hostApi(props.session.hostId),
          onClose: props.onClose,
          onHandedOver: props.onHandedOver as never,
        }),
      // EPIC-P117 T117.15: „Hier weiterarbeiten…“ — das Modul holt sich die Session-HTTP des Hosts selbst.
      renderLeadHandover: (props) =>
        h(LeadHandoverModal, {
          session: props.session as never,
          onClose: props.onClose,
          onMoved: props.onMoved,
        }),
      renderCardDecision: (props) =>
        h(approvals.CardDecision, { req: props.req as never, onDecided: props.onDecided }),
    },
    frame: {
      renderSkillSuggestions: skillSuggestions.render,
      useOpenWindows,
      targetKey: (t) => targetKey(asWindowTarget(t)),
      openFilesRoot: files.requestOpenRoot,
      renderVcsRail: (props) => h(vcs.VcsRail, props),
    },
  }));
  use(wireSettingsFeature({
    openPopout: popout,
    asWindowTarget,
    copyText: opts.copyText,
    settingsSound: opts.settingsSound,
    settingsPushDevice: opts.settingsPushDevice,
    shortcutHintsOn: opts.shortcutHintsOn,
    applyShortcutHints: opts.applyShortcutHints,
  }));
  return (wired = { Providers: compose() });
}
