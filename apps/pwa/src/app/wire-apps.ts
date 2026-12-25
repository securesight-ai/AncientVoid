import { h } from "preact";
import type { ComponentChildren, VNode } from "preact";
import { getOpenWindows, isPopoutWindow, type PopoutResult } from "./windows/windows.ts";
import { windowFor, type WindowMessage, type WindowTarget } from "./windows/protocol.ts";
import type { AppsFeature } from "../features/apps/index.ts";
import { createAppsFeature } from "../features/apps/index.ts";
import { useAppsState } from "../features/apps/application/use-apps.ts";
import { parseEmbedOrigins } from "../features/apps/domain/target.ts";
import { obsidianUri } from "../features/apps/domain/obsidian.ts";
import type { ObsidianAppEntry } from "../features/apps/domain/types.ts";
import { createAppsStorage } from "../features/apps/infrastructure/apps-storage.ts";
import { createDesktopAppsHttpClient } from "../features/apps/infrastructure/desktop-api.ts";
import type { ObsidianLink } from "../features/vault/application/frame.ts";
import { createVaultHttpClient } from "../features/vault/infrastructure/api.ts";
import { appHttp } from "../shared/session/http.ts";
import { TabIcon, type TabIconName } from "./TabIcon.tsx";

/** Wie `SIDEBAR_ENTRIES`: lokale Symbole mit fester Beschriftung. Die Reihenfolge ist die der Auswahl. */
const APP_ICONS: readonly { id: TabIconName; label: string }[] = [
  { id: "browser", label: "Browser" },
  { id: "notizen", label: "Notizen" },
  { id: "entwuerfe", label: "Entwürfe" },
  { id: "code", label: "Code" },
  { id: "terminal", label: "Terminal" },
  { id: "datei", label: "Dateien" },
  { id: "graph", label: "Diagramm" },
  { id: "medien", label: "Medien" },
  { id: "git", label: "Git" },
  { id: "forge", label: "Schmiede" },
  { id: "suche", label: "Suchen" },
  { id: "baum", label: "Projektbaum" },
];

/** Der Geräteliste der Apps — eine Instanz, gelesen von den Einstellungen, der Seite und den Notizen. */
const storage = createAppsStorage({ icons: APP_ICONS.map((icon) => icon.id) });
const vaultApi = createVaultHttpClient(appHttp);

/** EPIC-P115 T115.4: die Fenster der App kommen aus `app/windows`; das Feature kennt nur seine Kennung. */
export type AppsWindowDeps = {
  openPopout: (target: WindowTarget, drop?: { left: number; top: number }) => Promise<PopoutResult>;
  postWindowMessage: (msg: WindowMessage) => void;
  subscribeWindows: (listener: () => void) => () => void;
};

const appTarget = (appId: string): WindowTarget => ({ kind: "app", appId });

/**
 * EPIC-P115 — Verdrahtung des Features apps: Speicher, Symbole aus app/, die Bauzeit-Freigabe
 * zum Einbetten und der Umgang mit dem Browser und den eigenen Fenstern.
 */
export function wireAppsFeature(windows: AppsWindowDeps): AppsFeature {
  // Die Freigabe gibt der Betreiber beim Bauen; das Formular entscheidet das nie.
  const grant = parseEmbedOrigins(import.meta.env.VITE_AV_EMBED_ORIGINS as string | undefined);
  return createAppsFeature({
    storage,
    icons: APP_ICONS,
    embedOrigins: grant.origins,
    embedOriginProblems: grant.problems,
    hubOrigin: location.origin,
    RenderIcon: ({ id }) => h(TabIcon, { name: id as TabIconName }),
    openExternal: (url) => globalThis.window.open(url, "_blank", "noopener,noreferrer") !== null,
    openAppWindow: (appId) => windows.openPopout(appTarget(appId)),
    recallAppWindow: (appId) => {
      const open = windowFor(getOpenWindows(), appTarget(appId));
      if (!open) return false;
      windows.postWindowMessage({ type: "recall", id: open.id });
      return true;
    },
    appWindowId: (appId) => windowFor(getOpenWindows(), appTarget(appId))?.id ?? null,
    subscribeAppWindows: windows.subscribeWindows,
    inAppWindow: isPopoutWindow(),
    vaultRoots: async () => {
      const vault = await vaultApi.state();
      return vault.configured && vault.root ? [{ root: vault.root, label: vault.label ?? vault.root }] : [];
    },
    launcher: createDesktopAppsHttpClient(appHttp),
  });
}

/**
 * EPIC-P115 T115.5: der Weg nach Obsidian für die Notizenansicht. Er existiert nur, wenn ein Eintrag dieses
 * Geräts den angezeigten Notizen-Ordner einem Obsidian-Vault zuordnet (Regel 5 des Epics, AC-P115-7).
 */
export function useObsidianLink(vaultRoot: string | null, path?: string): ObsidianLink | null {
  const apps = useAppsState(storage);
  if (vaultRoot === null || apps.status !== "ok") return null;
  const entry = apps.entries.find((candidate): candidate is ObsidianAppEntry => candidate.kind === "obsidian" && candidate.root === vaultRoot);
  if (!entry) return null;
  const target = obsidianUri(path === undefined ? { vault: entry.vault } : { vault: entry.vault, file: path });
  return target.ok ? { uri: target.uri, vault: entry.vault } : null;
}
