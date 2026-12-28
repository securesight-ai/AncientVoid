import { AreaLinks, areaLabels } from "./AreaLinks.tsx";
import { t } from "../../shared/i18n/index.ts";
import { statisticsFeature } from "../wire-statistics.ts";
import { ApprovalQueuePane } from "../../features/approvals/presentation/ApprovalQueuePane.tsx";
import { useEffect, useLayoutEffect } from "preact/hooks";
import type { ListPage } from "../route.ts";
import { registerShortcut, comboLabel, ariaCombo } from "../shortcut-registry.ts";
import { DesktopPage } from "../../features/desktop/presentation/DesktopPage.tsx";
import { MediaPage } from "../../features/media/presentation/MediaPage.tsx";
import { MediaAnalysePage } from "../../features/media/presentation/MediaAnalysePage.tsx";
import { AppPage } from "../../features/apps/presentation/AppPage.tsx";
import { useAppEntry } from "../../features/apps/application/use-apps.ts";
import { ListSettings } from "./ListSettings.tsx";
import { StatusPage } from "../../features/status/presentation/StatusPage.tsx";
import { VaultTabs } from "../../features/vault/presentation/VaultTabs.tsx";
import { SwarmsPane } from "../../features/swarm/presentation/SwarmsPane.tsx";
import { FabricPane } from "../../features/fabric/presentation/FabricPane.tsx";
import { AutomationsPane } from "../../features/automations/presentation/AutomationsPane.tsx";
import { TerminalPage } from "../../features/terminal/presentation/TerminalEntry.tsx";
import { ReleaseNotesPage } from "../../features/release-notes/presentation/ReleaseNotesPage.tsx";
import { PentestPage } from "../../features/pentest/presentation/PentestPage.tsx";
import { MockupsPage } from "../../features/mockups/presentation/MockupsPage.tsx";
import { NetzPage } from "../../features/netz/presentation/NetzPage.tsx";
import { hostLabel, useHubStatus } from "./hub-status.ts";

export const TITLES: Partial<Record<ListPage, string>> = {
  approvals: "Freigaben",
  statistics: "Statistik",
  settings: "Einstellungen",
  media: "Medien",
  analyse: "Analyse",
  pc: "Am PC eintippen",
  netz: "Netz",
  status: "Provider-Status",
  vault: "Notizen",
  swarms: "Agenten-Swarms",
  fabric: "Fabric",
  automationen: "Automationen",
  terminal: t("common.terminal"),
  releasenotes: t("common.release_notes"),
  pentest: t("pentest.title"),
  mockups: t("mockups.title"),
};

/**
 * EPIC-P34 T34.2 (desktop only): tool pages use the detail column instead of the 420 px list column.
 * The tiles stay mounted underneath (main.tsx marks them inert) — unmounting would reconnect every
 * WebSocket and could flicker an unsent draft. Data comes from what `App` already polls.
 */
export function ToolPane({
  page,
  app = null,
  onClose,
  onSwitchToken,
  vaultFile = null,
  vaultTab = "notizen",
  statTab = null,
  onPopout,
  closeLabel = t("common.close"),
  escCloses = true,
  closeButton = escCloses,
  initialHash,
}: {
  /** EPIC-P115: null, wenn `app` gesetzt ist — dann zeigt der Rahmen eine App-Seite. */
  page: ListPage | null;
  /** EPIC-P115: Kennung der App, die der Rahmen statt einer Werkzeugseite zeigt. */
  app?: string | null;
  onClose: () => void;
  onSwitchToken: () => void;
  /** EPIC-P49: Datei-Deep-Link für die Vault-Seite. */
  vaultFile?: string | null;
  /** BUG-0257: Reiter der Analyse-Seite (#/statistik/metriken). */
  statTab?: "hosts" | "metriken" | "inferenz" | "evaluation" | null;
  /** EPIC-P74 T74.6: Reiter im Notizen-Bereich (#/notizen/wissen). */
  vaultTab?: "notizen" | "wissen";
  onPopout?: () => void;
  closeLabel?: string;
  /** Im eigenen Fenster schließt Esc nichts: das Fenster gibt man mit dem Knopf zurück. */
  escCloses?: boolean;
  closeButton?: boolean;
  initialHash?: string;
}) {
  const hub = useHubStatus();
  // BUG-0106: Preact 11 spült passive Effekte erst im nächsten
  // requestAnimationFrame — die Pane ist schon sichtbar, bevor dieser
  // Keydown-Listener hängt, und ein sofortiges Esc (unter CI-Last) ging
  // ins Leere. useLayoutEffect hängt die Registrierung synchron beim
  // DOM-Commit. Ein Dialog in der Pane (Farbwähler, T34.5) behandelt Esc
  // selbst und markiert das Event (defaultPrevented).
  // EPIC-P51 T51.5: Esc läuft über die Shortcut-Registry.
  useLayoutEffect(() => {
    if (!escCloses) return;
    const off = registerShortcut("tool.close", (e) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      onClose();
    });
    return off;
  }, [onClose, escCloses]);
  // EPIC-P115: eine App-Karte trägt den Namen der App; fehlt der Eintrag, den Namen des Bereichs.
  const appName = useAppEntry(app).entry?.name;
  const title = app ? (appName ?? areaLabels.apps) : page ? (TITLES[page] ?? "") : "";
  return (
    <section class="tool-pane" aria-label={title}>
      <header class="tool-pane-head">
        <h2>{title}</h2>
        <span >
          {onPopout && (
            <button type="button" class="tool-pane-popout" aria-label={t("common.open_in_window")} title={t("common.open_in_window")} onClick={onPopout}>
              ⧉
            </button>
          )}
          {closeButton && (
            <button type="button" class="tool-pane-close" aria-label={closeLabel} title={t("common.close_combo", { "label": closeLabel, "combo": comboLabel("tool.close") })} aria-keyshortcuts={ariaCombo("tool.close")} data-shortcut="tool.close" onClick={onClose}>
              ×
            </button>
          )}
        </span>
      </header>
      {closeButton && page && <AreaLinks page={page} />}
      <div class="tool-pane-body">
        {app && <AppPage key={app} appId={app} onRelease={onClose} />}
        {page === "approvals" && <ApprovalQueuePane />}
        {page === "statistics" && <statisticsFeature.StatisticsPage {...(statTab ? { tab: statTab } : {})} />}
        {page === "settings" && <ListSettings onSwitchToken={onSwitchToken} />}
        {page === "media" && <MediaPage />}
        {page === "analyse" && <MediaAnalysePage sessions={hub.sessions} />}
        {page === "pc" && <DesktopPage />}
        {page === "status" && <StatusPage adapters={hub.adapters} usage={hub.usage} connected={hub.connected} asOf={hub.lastOkAt} host={hostLabel(hub.hosts)} />}
        {page === "vault" && <VaultTabs {...(vaultFile ? { initialFile: vaultFile } : {})} initialTab={vaultTab} />}
        {page === "swarms" && <SwarmsPane initialHash={initialHash} />}
        {page === "fabric" && <FabricPane />}
        {page === "automationen" && <AutomationsPane />}
        {page === "terminal" && <TerminalPage />}
        {page === "releasenotes" && <ReleaseNotesPage />}
        {page === "mockups" && <MockupsPage />}
        {page === "pentest" && <PentestPage />}
        {page === "netz" && <NetzPage />}
      </div>
    </section>
  );
}
