import { HubStatusDetails } from "./shell/HubStatusDetails.tsx";
import { deskNo } from "./desks/desks.ts";
import type { TileRef } from "./workspace/tiles.ts";
import { AreaLinks } from "./shell/AreaLinks.tsx";
import { TabIcon } from "./TabIcon.tsx";
import { ChatEntryIcon } from "./ChatEntryIcon.tsx";
import { ariaCombo, comboLabel } from "./shortcut-registry.ts";
import { t } from "../shared/i18n/index.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import type { SessionRecord } from "./api.ts";
import { ProfilePicker } from "../features/session/presentation/ProfilePicker.tsx";
import { Dashboard } from "../features/overview/presentation/Dashboard.tsx";
import { NotificationCenter } from "../features/notifications/presentation/NotificationCenter.tsx";
import { GlobalDock, type Page } from "./Dock.tsx";
import { ListSettings } from "./shell/ListSettings.tsx";
import { appHash, pageHash } from "./route.ts";
import { setHere } from "./command-context.ts";
import { openCommandBar } from "../features/commands/index.ts";
import { ApprovalQueuePane } from "../features/approvals/presentation/ApprovalQueuePane.tsx";
import { StatusPage } from "../features/status/presentation/StatusPage.tsx";
import { AppPage } from "../features/apps/presentation/AppPage.tsx";
import { CreateSession } from "../features/new-session/presentation/CreateSession.tsx";
import { MediaPage } from "../features/media/presentation/MediaPage.tsx";
import { MediaAnalysePage } from "../features/media/presentation/MediaAnalysePage.tsx";
import { DesktopPage } from "../features/desktop/presentation/DesktopPage.tsx";
import { VaultTabs } from "../features/vault/presentation/VaultTabs.tsx";
import { SwarmsPane } from "../features/swarm/presentation/SwarmsPane.tsx";
import { FabricPane } from "../features/fabric/presentation/FabricPane.tsx";
import { AutomationsPane } from "../features/automations/presentation/AutomationsPane.tsx";
import { statisticsFeature } from "./wire-statistics.ts";
import { TerminalPage } from "../features/terminal/presentation/TerminalEntry.tsx";
import { ReleaseNotesPage } from "../features/release-notes/presentation/ReleaseNotesPage.tsx";
import { PentestPage } from "../features/pentest/presentation/PentestPage.tsx";
import { NetzPage } from "../features/netz/presentation/NetzPage.tsx";
import { MockupsPage } from "../features/mockups/presentation/MockupsPage.tsx";
import { hostLabel, useHubStatus } from "./shell/hub-status.ts";
import { OVERVIEW_INTEREST, refreshHub, useHubPoll } from "./hub-poll.ts";
import { connDotClass, connectionLabel } from "./shell/ConnectionBadge.tsx";
import { getLastSession } from "./shell/last-session.ts";
import { DetachButton } from "./windows/DetachButton.tsx";
import { openChatWindow } from "./windows/chat-window.ts";
import { PhoneWindowControls } from "./windows/PhoneWindows.tsx";
import { NyxButton } from "../features/nyx/presentation/Nyx.tsx";
import { MiniPlayer } from "../features/media/presentation/MiniPlayer.tsx";
import { watchMiniSpace } from "./mini-space.ts";
import { Button, EmptyState } from "../shared/ui/index.ts";
import { tApp } from "./i18n.ts";

/** Sofort: der Stand meldet sich nur bei Neuigkeiten, und die Karten sollen nicht hinter der Freigaben-Liste daneben herhinken. */
const FOLLOW_MS = 0;
/** Takt der relativen Zeiten („vor 3 min“). */
const CLOCK_MS = 15_000;

export function App({
  onOpen,
  ready,
  page,
  app = null,
  vaultFile = null,
  vaultTab = "notizen",
  statTab = null,
  wide = false,
  dock = true,
  bell = false,
  focused = null,
  tileNos,
  chatEntry = null,
}: {
  /** `newTile`: Ctrl/⌘-click — open next to the others (EPIC-P18). */
  onOpen: (session: SessionRecord, opts?: { newTile?: boolean; seq?: number; seqAt?: number }) => void;
  ready: () => void;
  /** T8.1: the page comes from the URL (#/neu, #/status …). */
  page: Page;
  /** EPIC-P115: Kennung der App, die statt einer Seite offen ist (`#/apps/<uuid>`); null = normale Seite. Dann ist `shown` null. */
  app?: string | null;
  /** EPIC-P49: Vault-Datei aus dem Hash (#/notizen/datei/<path>). */
  vaultFile?: string | null;
  /** EPIC-P74 T74.6: Reiter im Notizen-Bereich aus dem Hash (#/notizen/wissen). */
  vaultTab?: "notizen" | "wissen";
  /** EPIC-P34 T34.2: on a wide screen the tool pages live in the detail column (ToolPane); the list stays the list. */
  /** BUG-0257: Reiter der Analyse-Seite aus dem Hash (#/statistik/metriken). */
  statTab?: "hosts" | "metriken" | "inferenz" | "evaluation" | null;
  wide?: boolean;
  /** EPIC-P43 T43.7: die Warteschlange als eigenes Fenster hat kein Dock (ADR-0053 Punkt 2). */
  dock?: boolean;
  /** EPIC-P64 T64.4: Glocke als Flusselement im Topbar (bei sichtbarer Liste — main.tsx rendert sie sonst). */
  bell?: boolean;
  focused?: TileRef | null;
  /** EPIC-P86 T86.7: Nummer der Kachel (1–4), in der eine Session rechts offen ist — für die Zuordnung auf den Übersichtskarten (nur PC-Spalte). */
  tileNos?: Map<string, number>;
  /** Chat-Fassade WP2: der Umschalter in die Chat-Fläche — nur wenn dieser Hub einen Chat anbietet. */
  chatEntry?: { onOpen: () => void } | null;
}) {
  const shown: Page | null = app ? null : wide ? "dashboard" : page;
  useEffect(() => setHere({ page, sessionId: null, hostId: null, sessionRevision: null }), [page]);
  const setPage = (p: Page) => {
    location.hash = pageHash(p);
  };
  // T2.6: ein Hub ohne Freigaben (501) zählt als 0, nicht als Fehler — hub-poll.ts.
  useHubPoll(OVERVIEW_INTEREST);
  const hub = useHubStatus(FOLLOW_MS);
  const sessions = hub.loaded ? hub.sessions : null;
  const { hosts, adapters, usage, approvals, pendingApprovals } = hub;
  // Ohne Neuigkeit zeichnet der Abruf nichts neu — „vor 3 min“ soll trotzdem weiterlaufen.
  const [, setMinute] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setMinute((n) => n + 1), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);
  // BUG-0354: Der Mini-Player am Ende der Werkzeuge-Gruppe nimmt nur den freien Platz der Reihe
  // (mini-space.ts) — nichts läuft unter die Glocke oder über den rechten Rand.
  const topbarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const topbar = topbarRef.current;
    return topbar ? watchMiniSpace(topbar) : undefined;
  }, []);

  return (
    <div class="app-page">
      <div class="topbar" ref={topbarRef}>
        {/* EPIC-P23 T23.1: "AncientVoid" leads to the overview from everywhere, the last session marked there. */}
        <h1>
          <button class="brand-link" type="button" title={t("app.to_overview")} onClick={() => setPage("dashboard")}>
            <span class="brand-cube" aria-hidden="true" />
            <span class="brand-name">{tApp("app.ancientvoid")}</span>
          </button>
        </h1>
        {deskNo() > 1 && <span class="desk-tag" role="img" data-testid="desk-tag" title={tApp("windows.desk_name", { n: deskNo() })} aria-label={tApp("windows.desk_name", { n: deskNo() })}><TabIcon name="schirm" />{deskNo()}</span>}
        {/* Chat-Fassade WP2: weit oben, weil der Wechsel zwischen den Flächen kein Umweg sein darf. */}
        {chatEntry && (
          <button class="link-btn chat-entry-button" type="button" onClick={chatEntry.onOpen} title={tApp("app.chat_hint")}>
            <ChatEntryIcon />
            <span class="sr-only">{tApp("app.chat")}</span>
          </button>
        )}
        <div style="display: flex; gap: 10px; align-items: center">
          <button class="link-btn command-open" type="button" onClick={() => openCommandBar()} aria-label={`${tApp("dock.search")} · ${t("common.voice_order")}`}
            title={tApp("dock.searchTitle", { combo: comboLabel("command.toggle") })}
            aria-keyshortcuts={ariaCombo("command.toggle")} data-shortcut="command.toggle">
            <TabIcon name="suche" />
          </button>
          {/* EPIC-P43 T43.7: die Warteschlange als eigenes Fenster (nur am PC, letzte Taste im Kopf). */}
          {shown === "dashboard" && <DetachButton target={{ kind: "queue" }} label={t("common.queue")} />}
          {/* Fenster am Handy (Entwurf 2026-12-03_fenster): ⧉ legt die Seite ab, die Zahl öffnet den Wechsler. */}
          {!wide && <PhoneWindowControls />}
          {/* Am Handy zuletzt: so bleibt die Glocke rechts neben Meldungen frei (14-notifications.css). */}
          <div class="status-pill">
            <span class={connDotClass(hub)} data-testid="hub-dot" title={connectionLabel(hub)} />
            <NyxButton online={hub.connected} sessions={hub.sessions} approvals={approvals} onChanged={refreshHub}
              details={(close) => <HubStatusDetails focused={focused}
                onOpenApprovals={() => { close(); setPage("approvals"); }}
                onOpenStatus={() => { close(); setPage("status"); }} />} />
            {bell && <NotificationCenter flow />}
          </div>
          {/* EPIC-P104 (Nutzerauftrag 04.12., BUG-0353): am PC hängt der Mini-Player in der
           * Kachelleiste rechts von den Layout-Buttons (TileWorkspace); hier steht er nur
           * ohne Kachelleiste. Sichtbar erst, wenn ein Medium aktiv ist — ohne Medium rendert er null. */}
          {!wide && <MiniPlayer />}
        </div>
      </div>

      {/* Nur Ladefehler bei stehender Verbindung; eine Trennung zeigt allein das Verbindungs-Badge. */}
      {hub.connected && hub.error && (
        <div class="card" data-testid="load-error" role="alert" style="color: var(--err)">
          {hub.error}{" "}
          <Button onClick={refreshHub}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {!app && !wide && <AreaLinks page={page} />}
      {app && <AppPage key={app} appId={app} onRelease={() => location.replace(pageHash("dashboard"))} />}
      {shown === "new" && (
        <CreateSession
          adapters={adapters}
          hosts={hosts}
          onCreated={(s: SessionRecord) => onOpen(s)}
        />
      )}

      {shown === "settings" && <ListSettings onSwitchToken={ready} />}

      {shown === "approvals" && <ApprovalQueuePane />}

      {shown === "status" && <StatusPage adapters={adapters} usage={usage} connected={hub.connected} asOf={hub.lastOkAt} host={hostLabel(hosts)} />}

      {shown === "media" && <MediaPage />}

      {shown === "analyse" && <MediaAnalysePage sessions={sessions ?? []} />}

      {shown === "pc" && <DesktopPage />}

      {shown === "vault" && <VaultTabs {...(vaultFile ? { initialFile: vaultFile } : {})} initialTab={vaultTab} />}
      {shown === "swarms" && <SwarmsPane />}
      {shown === "fabric" && <FabricPane />}
      {shown === "automationen" && <AutomationsPane />}
      {shown === "statistics" && <statisticsFeature.StatisticsPage {...(statTab ? { tab: statTab } : {})} />}
      {shown === "terminal" && <TerminalPage />}
      {shown === "releasenotes" && <ReleaseNotesPage />}
      {shown === "pentest" && <PentestPage />}
      {shown === "netz" && <NetzPage />}
      {shown === "mockups" && <MockupsPage />}
      {shown === "dashboard" && sessions?.length === 0 && <ProfilePicker />}
      {shown === "dashboard" &&
        (sessions === null ? (
          <EmptyState text={t("common.loading_short")} />
        ) : (
          <Dashboard
            sessions={sessions}
            hosts={hosts}
            onOpen={(session, opts) => onOpen(session as SessionRecord, opts)}
            pendingApprovals={pendingApprovals}
            approvals={approvals}
            onOpenApprovals={() => setPage("approvals")}
            lastSession={getLastSession()}
            probeAvailable={adapters.some((a) => a.id === "dummy")}
            tileNos={tileNos}
          />
        ))}

      {dock && (
        <div class="dock-stack">
          <GlobalDock active={app ? null : page} activeApp={app} onNavigate={setPage} onOpenApp={(appId) => { location.hash = appHash(appId); }} onOpenChatWindow={chatEntry ? () => openChatWindow(chatEntry.onOpen) : undefined} />
        </div>
      )}
    </div>
  );
}
