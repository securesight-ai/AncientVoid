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
import { wireOverviewFrame } from "../features/overview/frame.ts";
import { wireSessionFrame } from "../features/session/frame.ts";
import { wireSettingsFrame } from "../features/settings/frame.ts";
import { FileViewer } from "../features/files/FileViewer.tsx";
import { KnowledgePanel } from "../features/knowledge/KnowledgePanel.tsx";
import { createVaultFeature } from "../features/vault/index.ts";
import { createVaultHttpClient } from "../features/vault/infrastructure/api.ts";
import { createStatusFeature } from "../features/status/index.ts";
import { createStatusHttpClient } from "../features/status/infrastructure/api.ts";
import { createTeamFeature } from "../features/team/index.ts";
import { createTeamHttpClient } from "../features/team/infrastructure/api.ts";
import { createDesktopFeature } from "../features/desktop/index.ts";
import { createDesktopHttpClient } from "../features/desktop/infrastructure/api.ts";
import { createVcsFeature } from "../features/vcs/index.ts";
import { createVcsHttpClient } from "../features/vcs/infrastructure/api.ts";
import { getHubStatus, publishHubStatus, subscribeHubStatus } from "./shell/hub-status.ts";
import { fileHash, forgeHash, gitHash, pageHash, sessionHash, vaultFileHash, vaultKnowledgeHash } from "./route.ts";
import {
  SIDEBAR_ENTRIES,
  SIDEBAR_KEY,
  loadSidebar,
  parseSidebar,
  saveSidebar,
  subscribeSidebar,
} from "./shell/sidebar.ts";
import { requestFilesOpenPath, requestFilesOpenRoot } from "../features/files/open-requests.ts";
import { requestOverviewFilter } from "../features/overview/filter.ts";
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

let done = false;

export type WirePwaFrameOptions = {
  /** Vault-Kopieren: Ablage bleibt in main (shared/clipboard schon dort verdrahtet). */
  copyText: (text: string) => Promise<boolean>;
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
  });
  wireOverviewFrame({
    useOpenWindows,
    targetKey: (t) => targetKey(asWindowTarget(t)),
    openFilesRoot: requestFilesOpenRoot,
    renderVcsRail: (props) => h(vcs.VcsRail, props),
  });
  wireSettingsFrame({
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
  });
}
