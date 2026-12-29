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
import { openAnalysis, wireNewSessionFeature } from "./wire-new-session.ts";
import { wireBrowserFeature } from "./wire-browser.ts";
import { providerCollector, type FrameProvider } from "./frame-providers.ts";
import { wireApprovalsFeature } from "./wire-approvals.ts";
import { wireCodeFeature } from "./wire-code.ts";
import { wireCommandsFeature } from "./wire-commands.ts";
import { readSnapshot, importSnapshot } from "../features/evaluation/infrastructure/results.ts";
import { preselectHarness } from "../features/new-session/infrastructure/prefill.ts";
import { createNewSessionHttpClient } from "../features/new-session/infrastructure/api.ts";
import { wireNyxFeature } from "./wire-nyx.ts";
import { useObsidianLink, wireAppsFeature } from "./wire-apps.ts";
import { wireSkillSuggestions } from "./wire-skill-suggestions.ts";
import { wireProjectMemory } from "./wire-project-memory.ts";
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
import { vaultDeviceStore } from "../features/vault/infrastructure/device-store.ts";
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
import { createNetzFeature } from "../features/netz/index.ts";
import { createPentestHttpClient } from "../features/pentest/infrastructure/api.ts";
import { createTeamFeature } from "../features/team/index.ts";
import { createTeamHttpClient } from "../features/team/infrastructure/api.ts";
import { createDesktopFeature } from "../features/desktop/index.ts";
import { createDesktopHttpClient } from "../features/desktop/infrastructure/api.ts";
import { createVcsFeature } from "../features/vcs/index.ts";
import { createVcsHttpClient } from "../features/vcs/infrastructure/api.ts";
import { wireOverviewFeature } from "./wire-overview.ts";
// Chat-Fassade WP2: der Frame der Chat-Fläche gehört an die App-Wurzel (T112.126).
import { HeadAction, HeadActions, HeadBar, HeadPlan } from "../features/session/presentation/HeadBar.tsx";
import { wireChatFeature } from "./wire-chat.ts";
import { chatDictation } from "./chat-dictation.ts";
import { SessionChatEntry } from "./SessionChatEntry.tsx";
import type { ChatFeature } from "../features/chat/index.ts";
import { createComposerFeature } from "../features/composer/index.ts";
import type { HandoverApi } from "../features/session/presentation/Handover.tsx";
import { wireAttachmentsFeature } from "./wire-attachments.ts";
import { wireDiscoveryFeature } from "./wire-discovery.ts";
import { wireForgeFeature } from "./wire-forge.ts";
import { wireSwarmFeature } from "./wire-swarm.ts";
import { createClipboardFeature } from "../features/clipboard/index.ts";
import type { ClipboardCopyPort, ClipboardShelfPort } from "../features/clipboard/application/ports.ts";
import { wireSttFeature } from "./wire-stt.ts";
import { jumpToSource, removeSource, sourcesBlock, useSources } from "./sources.ts";
import { registerField, touchField } from "./command-context.ts";
import { Button } from "../shared/ui/index.ts";
import { getHubStatus, publishHubStatus, subscribeHubStatus } from "./shell/hub-status.ts";
import { fileHash, forgeHash, gitHash, netzTabHash, pageHash, sessionHash, vaultFileHash, vaultKnowledgeHash } from "./route.ts";
import { DetachButton } from "./windows/DetachButton.tsx";
import { PhoneWindowMenuItem } from "./windows/PhoneWindows.tsx";
import { pointerOutside } from "./windows/drag.ts";
import { canDetach } from "./windows/DetachButton.tsx";
import {
  VIEW_LABEL,
  viewKindOfTab,
  windowFor,
  type WindowTarget,
} from "./windows/protocol.ts";
import {
  getOpenWindows,
  openPopout,
  postWindowMessage,
  subscribeWindows,
  usePanelWindows,
  windowGeometry,
} from "./windows/windows.ts";
import { openWorkspaceContent } from "./workspace/open-content.ts";
import { wireAccessFeature } from "./wire-access.ts";
import { createProposalCardPort } from "../features/access/index.ts";
import type { OpenContentRef } from "../features/session/application/frame.ts";
import type { WorkspaceContent } from "./workspace/content.ts";
import { tApp } from "./i18n.ts";
import { appHttp } from "../shared/session/http.ts";

const hub = {
  getHubStatus,
  publishHubStatus,
  subscribeHubStatus,
};

let wired: { Providers: FrameProvider; chat: ChatFeature } | null = null;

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
};

/** Einmal vor dem ersten Feature-Render aufrufen. */
export function wirePwaFrame(opts: WirePwaFrameOptions): { Providers: FrameProvider; chat: ChatFeature } {
  if (wired) return wired;
  const { use, compose } = providerCollector();
  const search = use(wireSearchFeature());
  const { KnowledgePanel } = use(wireKnowledgeFeature());
  /** Jede Kachel, die ein Fachfeature oeffnen will: die Sicht der Session oder der Kachelinhalt des Rasters. */
  const openContent = (ref: OpenContentRef | { sessionId: string; hostId?: string; content?: WorkspaceContent }) => openWorkspaceContent(ref);
  const popout = (target: WindowTarget, drop?: { left: number; top: number }, placement?: Parameters<typeof openPopout>[2]) =>
    openPopout(target, drop, placement);
  const Detach = (props: {
    target: WindowTarget;
    label: string;
    onDetached?: () => void;
    class?: string;
  }) =>
    h(DetachButton, {
      target: props.target,
      label: props.label,
      onDetached: props.onDetached,
      class: props.class,
    });

  const stt = use(wireSttFeature({ push: (text, origin) => opts.clipboard.shelf.pushShelf(text, origin) }));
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
      useSources,
      jumpToSource,
      removeSource,
      sourcesBlock,
      renderAttachmentPicker: (props) =>
        h(attachments.AttachmentPicker, {
          attachments: props.attachments,
          onChange: props.onChange,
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

  const access = use(wireAccessFeature({ copyPath: opts.accessCopyPath }));
  let chatFeature: ChatFeature | null = null;
  const session = use(createSessionFeature({
    openContent,
    openPopout: popout,
    chatEntry: (item) => (chatFeature ? h(SessionChatEntry, { feature: chatFeature, item }) : null),
    postWindowMessage,
    useOpenWindows: usePanelWindows,
    windowFor: (registry, target) =>
      windowFor(registry, target) ?? undefined,
    viewKindOfTab,
    viewLabel: VIEW_LABEL,
    DetachButton: Detach,
    PhoneWindowMenuItem: (props) => h(PhoneWindowMenuItem, props),
    openFilesPath: files.requestOpenPath,
    sessionHash,
    fileHash,
    composer: {
      Composer: (props) => h(composer.Composer, props),
      leseVerlauf: composer.leseVerlauf,
      verlaufAuffrischen: composer.verlaufAuffrischen,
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
    // EPIC-P124 T124.5: die Karte im Chat öffnet den Zugang-Dialog des Features `access` und lehnt über ihn ab.
    accessProposals: createProposalCardPort(access.frame.proposalDialog, access.frame.api),
    approvals: {
      ApprovalCard: (props) =>
        h(approvals.ApprovalCard, {
          req: props.req,
          onDecided: props.onDecided,
          api: props.api,
        }),
    },
    ...hub,
  }));

  use(createVaultFeature({
    api: createVaultHttpClient(appHttp),
    device: vaultDeviceStore,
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
    useObsidianLink,
  }));
  use(createStatusFeature({ api: createStatusHttpClient(appHttp) }));
  use(createFabricFeature({ api: createFabricHttpClient(appHttp) }));
  const evaluation = use(createEvaluationFeature({
    api: createEvaluationHttpClient(appHttp),
    shell: {
      sessionHash, readSnapshot, importSnapshot,
      available: () => hub.getHubStatus().adapters.map((a) => a.id),
      async choose(adapter, model, effort) {
        const { models } = await createNewSessionHttpClient(appHttp).forHost(null).adapterModels(adapter);
        const match = models?.find((m) => m.id === model);
        if (!match || (effort && !match.efforts?.includes(effort))) throw new Error("catalog");
        preselectHarness(adapter, model, effort);
        location.hash = pageHash("new");
      },
    },
  }));
  setStatisticsEvaluationTab(() => h(evaluation.EvaluationPage, {}));
  use(createReleaseNotesFeature({
    api: createReleaseNotesHttpClient(appHttp),
    renderMarkdown: (props) => h(Markdown, props),
  }));
  use(createFleetFeature({ api: createFleetHttpClient(appHttp) }));
  use(createPentestFeature({ api: createPentestHttpClient(appHttp) }));
  // EPIC-P110 T110.8: das Netz-Cockpit; die Adressen seiner Reiter gehören dem Router.
  use(createNetzFeature({
    http: appHttp,
    analysiere: openAnalysis,
    hashes: { netz: pageHash("netz"), tab: netzTabHash, vaultDatei: vaultFileHash },
  }));
  use(createTeamFeature({ api: createTeamHttpClient(appHttp) }));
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
  const projectMemory = wireProjectMemory(use);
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
    listen: stt.listenOnce,
  }));
  wirePageFeatures(use);
  use(wireAppsFeature({ openPopout: popout, postWindowMessage, subscribeWindows }));
  use(wireAutomationsFeature({ getHubStatus: hub.getHubStatus, subscribeHubStatus: hub.subscribeHubStatus }));
  use(wireNewSessionFeature({
    takeHandOver: session.frame.device.takeHandOver,
    getHubStatus: hub.getHubStatus,
    subscribeHubStatus: hub.subscribeHubStatus,
    composer: {
      Composer: (props) => h(composer.Composer, props),
      SkillPicker: (props) => h(composer.SkillPicker, props),
      createHttpClient: composer.createHttpClient,
      loadSelectedWorkflow: composer.loadSelectedWorkflow,
      rememberedSkill: composer.rememberedSkill,
    },
  }));
  const overview = use(wireOverviewFeature({
    registerShortcut: opts.registerShortcut,
    hostApi: opts.hostApi,
    renderSkillSuggestions: skillSuggestions.render,
    renderProjectMemory: projectMemory.render,
    openFilesRoot: files.requestOpenRoot,
    discovery,
    approvals,
    vcs,
  }));
  use(wireSettingsFeature({
    openPopout: popout,
    copyText: opts.copyText,
    settingsSound: opts.settingsSound,
    settingsPushDevice: opts.settingsPushDevice,
  }));
  const chat = use(
    wireChatFeature(
      { ApprovalCard: (props) => h(approvals.ApprovalCard, { req: props.req, onDecided: props.onDecided }) },
      // Der Chat hört über dasselbe wie das Diktat — Quelle, Wahl und Gründe bleiben eins (ADR-0094).
      chatDictation(stt),
      (props) => h(attachments.LightboxShell, props),
      { Bar: (props) => h(HeadBar, props), Plan: (props) => h(HeadPlan, props), Actions: (props) => h(HeadActions, props), Action: (props) => h(HeadAction, props) },
    ),
  );
  chatFeature = chat;
  return (wired = { Providers: compose(), chat });
}
