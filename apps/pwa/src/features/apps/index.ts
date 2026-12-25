import { h, type ComponentChildren, type VNode } from "preact";
import type { AppsFrame } from "./application/frame.ts";
import { AppsFrameContext } from "./application/frame-context.ts";
import type { AppsLauncherPort, AppsStoragePort, VaultRoot } from "./application/ports.ts";
import { createEditorIndex } from "./application/editors.ts";
import type { AppWindowResult } from "./domain/types.ts";
import { judgeEntry } from "./domain/target.ts";
import { AppsSettings } from "./presentation/AppsSettings.tsx";

/** EPIC-P125 T125.5: das Symbol eines Eintrags für Menü und Schale — aus dem Starter, sonst das der Liste. */
export { AppIcon } from "./presentation/AppIcon.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. Die Zielfreigabe kommt als Ursprungsliste; `judge` bindet sie. */
export type AppsFeatureDeps = {
  storage: AppsStoragePort;
  icons: readonly { id: string; label: string }[];
  embedOrigins: readonly string[];
  embedOriginProblems: readonly string[];
  hubOrigin: string;
  RenderIcon: (props: { id: string }) => ComponentChildren;
  openExternal: (url: string) => boolean;
  /** EPIC-P115 T115.4 — die Fenster der App. Ihr Ziel kennt nur die Verdrahtung (`app/wire-apps.ts`). */
  openAppWindow: (appId: string) => Promise<AppWindowResult>;
  recallAppWindow: (appId: string) => boolean;
  appWindowId: (appId: string) => string | null;
  subscribeAppWindows: (listener: () => void) => () => void;
  inAppWindow: boolean;
  /** EPIC-P115 T115.5 — die Notizen-Ordner des Hubs für die Zuordnung eines Obsidian-Eintrags. */
  vaultRoots: () => Promise<VaultRoot[]>;
  /** EPIC-P125 — der Starter am Rechner des Hubs: Liste für die Übernahme, Start für den Tipp. */
  launcher: AppsLauncherPort;
};

export interface AppsFeature {
  AppsSettings: typeof AppsSettings;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: AppsFrame;
}

export function createAppsFeature(deps: AppsFeatureDeps): AppsFeature {
  const grant = { embedOrigins: deps.embedOrigins, hubOrigin: deps.hubOrigin };
  const editors = createEditorIndex(deps.appWindowId);
  // T125.5: Jedes Symbol wird einmal je Instanz geholt und als Objekt-URL behalten — Menü, Blatt und Einstellungen teilen es.
  const iconUrls = new Map<string, Promise<string | null>>();
  const iconUrl = (desktopId: string): Promise<string | null> => {
    let pending = iconUrls.get(desktopId);
    if (!pending) {
      pending = deps.launcher.icon(desktopId).then((blob) => (blob === null ? null : URL.createObjectURL(blob)));
      iconUrls.set(desktopId, pending);
    }
    return pending;
  };
  const frame: AppsFrame = {
    storage: deps.storage,
    icons: deps.icons,
    embedOrigins: deps.embedOrigins,
    embedOriginProblems: deps.embedOriginProblems,
    hubOrigin: deps.hubOrigin,
    judge: (entry) => judgeEntry(entry, grant),
    RenderIcon: deps.RenderIcon,
    openExternal: deps.openExternal,
    openAppWindow: deps.openAppWindow,
    recallAppWindow: deps.recallAppWindow,
    appWindowOpen: (appId) => deps.appWindowId(appId) !== null,
    subscribeAppWindows: deps.subscribeAppWindows,
    inAppWindow: deps.inAppWindow,
    claimEditor: editors.claim,
    isRunning: editors.isRunning,
    vaultRoots: deps.vaultRoots,
    launcher: deps.launcher,
    iconUrl,
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(AppsFrameContext.Provider, { value: frame }, children) as VNode;
  return { AppsSettings, Provider, frame };
}
