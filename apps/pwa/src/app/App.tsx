import { HubStatusDetails } from "./shell/HubStatusDetails.tsx";
import type { TileRef } from "./workspace/tiles.ts";
import { AreaLinks } from "./shell/AreaLinks.tsx";
import { SessionPicker } from "./shell/SessionPicker.tsx";
import { TabIcon } from "./TabIcon.tsx";
import { ariaCombo, comboLabel } from "./shortcut-registry.ts";
import { t } from "../shared/i18n/index.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import { hubApi, type AdapterInfo, type AdapterUsage } from "./api.ts";
import { type ApprovalRequest, type FleetHost, type SessionRecord } from "./api.ts";
import { Dashboard } from "../features/overview/presentation/Dashboard.tsx";
import { NotificationCenter } from "../features/notifications/presentation/NotificationCenter.tsx";
import { GlobalDock, type Page } from "./Dock.tsx";
import { pageHash } from "./route.ts";
import { registerField, setHere } from "./command-context.ts";
import { bindOverviewRegisterField } from "../features/overview/index.ts";
bindOverviewRegisterField((id, field) => registerField(id as "session_filter", field));
import { openCommandBar } from "../features/commands/index.ts";
import { ApprovalQueuePane } from "../features/approvals/presentation/ApprovalQueuePane.tsx";
import { StatusPage } from "../features/status/presentation/StatusPage.tsx";
import { SettingsPage } from "../features/settings/presentation/SettingsPage.tsx";
import { AccessSettings } from "../features/access/presentation/AccessSettings.tsx";
import { FleetSettings } from "../features/fleet/presentation/FleetSettings.tsx";
import { KnowledgeSettings } from "../features/knowledge/presentation/KnowledgeSettings.tsx";
import { TeamPairingSettings } from "../features/team/presentation/TeamPairingSettings.tsx";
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
import { MockupsPage } from "../features/mockups/presentation/MockupsPage.tsx";
import { publishHubStatus } from "./shell/hub-status.ts";
import { getLastSession } from "./shell/last-session.ts";
import { DetachButton } from "./windows/DetachButton.tsx";
import { PhoneWindowControls } from "./windows/PhoneWindows.tsx";
import { NyxButton } from "../features/nyx/presentation/Nyx.tsx";
import { MiniPlayer } from "../features/media/presentation/MiniPlayer.tsx";
import { watchMiniSpace } from "./mini-space.ts";
import { Button } from "../shared/ui/index.ts";
import { tApp } from "./i18n.ts";

export function App({
  onOpen,
  ready,
  page,
  vaultFile = null,
  vaultTab = "notizen",
  statTab = null,
  wide = false,
  dock = true,
  bell = false,
  focused = null,
  tileNos,
}: {
  /** `newTile`: Ctrl/⌘-click — open next to the others (EPIC-P18). */
  onOpen: (session: SessionRecord, opts?: { newTile?: boolean; seq?: number; seqAt?: number }) => void;
  ready: () => void;
  /** T8.1: the page comes from the URL (#/neu, #/status …). */
  page: Page;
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
}) {
  const [picking, setPicking] = useState(false);
  const shown: Page = wide ? "dashboard" : page;
  useEffect(() => setHere({ page, sessionId: null, hostId: null, sessionRevision: null }), [page]);
  const setPage = (p: Page) => {
    location.hash = pageHash(p);
  };
  const [sessions, setSessions] = useState<SessionRecord[] | null>(null);
  // EPIC-P6: hosts of the fleet (just this hub when nothing is paired).
  const [hosts, setHosts] = useState<FleetHost[]>([]);
  const [adapters, setAdapters] = useState<AdapterInfo[]>([]);
  const [usage, setUsage] = useState<Record<string, AdapterUsage>>({});
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  // T1.6-2: bottom-dock navigation replaces the top icon buttons ("Buttons
  // oben sind sehr schlecht zu bedienen" — real ergonomics feedback from
  // the mockup review). Settings didn't exist as a destination before.
  // T1.6-3: initialPage lets SessionTail's dock jump straight to "new" or
  // "settings" instead of always landing back on the dashboard.
  // T2.6: pending-approval count for the Dashboard banner. A 501 (no
  // ApprovalService configured on this hub) is a real, common state, not
  // an error to surface — same "feature genuinely absent" handling as
  // Approvals.tsx itself.
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  // BUG-0045: ein einzelner fehlgeschlagener Abruf ist kein Ausfall — erst der
  // zweite in Folge zeigt die Fehlerkarte (die Seite sonst nach unten schiebt).
  const failedPolls = useRef(0);
  // BUG-0354: Der Mini-Player am Ende der Werkzeuge-Gruppe nimmt nur den freien Platz der Reihe
  // (mini-space.ts) — nichts läuft unter die Glocke oder über den rechten Rand.
  const topbarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const topbar = topbarRef.current;
    return topbar ? watchMiniSpace(topbar) : undefined;
  }, []);

  useEffect(() => {
    let alive = true;
    // **Eigene Sitzungen sofort**, die Flotten-Sicht dahinter. Die eigene Liste liegt in
    // Millisekunden vor (gemessen 6 ms gegen `/api/sessions`), die Flotten-Sicht muss
    // jeden Partner befragen (gemessen 3,0 s; bei einem abwesenden Rechner deutlich
    // länger). Ohne diesen Schritt hing die Liste nach dem Zurücktippen auf dem Handy
    // sekundenlang bei „loading…“ und war nicht mehr zu brauchen — Nutzerfund
    // 24.11.2026: „Zurück-Taste funktioniert nicht, ich muss die App schließen“.
    hubApi
      .sessions()
      .then((eigene) => {
        if (alive) setSessions((vorher) => vorher ?? eigene);
      })
      .catch(() => undefined);
    const tick = async () => {
      try {
        const [fleet, a] = await Promise.all([
          // An older hub has no /api/fleet — its own list is the whole fleet.
          hubApi.fleet().catch(async () => ({ self: "", hosts: [] as FleetHost[], sessions: await hubApi.sessions() })),
          hubApi.adapters(),
        ]);
        if (!alive) return;
        setSessions(fleet.sessions);
        setHosts(fleet.hosts);
        setAdapters(a);
        failedPolls.current = 0;
        setError("");
        publishHubStatus({ connected: true, error: "", lastOkAt: Date.now(), sessions: fleet.sessions, hosts: fleet.hosts });
        hubApi
          .approvals("pending")
          .then((pending) => {
            if (!alive) return;
            setPendingApprovals(pending.length);
            const questions = pending.filter((p) => (p.tool?.questions?.length ?? 0) > 0).map((p) => p.sessionId);
            setApprovals((prev) => (prev.length === pending.length && prev.every((p, i) => p.id === pending[i]!.id) ? prev : pending));
            publishHubStatus({ pendingApprovals: pending.length, questionSessions: questions });
          })
          // 501: dieser Hub hat keine Freigaben — echte 0. Sonst den letzten Stand behalten.
          .catch((err: unknown) => {
            if (alive && err instanceof Error && /^501|not configured/.test(err.message)) {
              setPendingApprovals(0);
              setApprovals([]);
              publishHubStatus({ pendingApprovals: 0, questionSessions: [] });
            }
          });
        // T1.5-3/ADR-0004: one usage snapshot per known adapter, not per
        // session — fetched alongside the existing poll, not a second
        // independent timer.
        const usageEntries = await Promise.all(
          a.map(async (adapter) => [adapter.id, await hubApi.adapterUsage(adapter.id)] as const),
        );
        if (!alive) return;
        const usageByAdapter = Object.fromEntries(usageEntries);
        setUsage(usageByAdapter);
        publishHubStatus({ adapters: a, usage: usageByAdapter });
      } catch (err) {
        failedPolls.current += 1;
        if (alive && failedPolls.current >= 2) {
          const message = err instanceof Error ? err.message : "load failed";
          setError(message);
          publishHubStatus({ connected: false, error: message });
        }
      }
    };
    void tick();
    const timer = setInterval(tick, 3000);
    // T8.6: "Erneut versuchen" restarts the poll at once.
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [retry]);

  return (
    <div class="app-page">
      <div class="topbar" ref={topbarRef}>
        {/* EPIC-P23 T23.1: "AncientVoid" leads to the overview from everywhere, the last session marked there. */}
        <h1>
          <button class="brand-link" type="button" title={t("app.to_overview")} onClick={() => setPage("dashboard")}>
            <span class="brand-logo" aria-hidden="true" />
            <span class="brand-name">{tApp("app.ancientvoid")}</span>
          </button>
        </h1>
        <div style="display: flex; gap: 10px; align-items: center">
          <button class="link-btn command-open" type="button" onClick={openCommandBar} aria-label={`${tApp("dock.search")} · ${t("common.voice_order")}`}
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
            <span class={`conn-dot ${error ? "closed" : "live"}`} title={error || t("common.connected")} />
            <NyxButton online={!error} sessions={sessions ?? []} approvals={approvals} onChanged={() => setRetry((n) => n + 1)}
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

      {error && (
        <div class="card" data-testid="load-error" role="alert" style="color: var(--err)">
          {error}{" "}
          <Button onClick={() => setRetry((n) => n + 1)}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {!wide && <AreaLinks page={shown} />}
      {picking && <SessionPicker sessions={sessions} onClose={() => setPicking(false)} onOpen={(session) => { setPicking(false); onOpen(session); }} />}
      {shown === "new" && (
        <CreateSession
          adapters={adapters}
          hosts={hosts}
          onCreated={(s: SessionRecord) => onOpen(s)}
        />
      )}

      {shown === "settings" && (
        <SettingsPage
          onSwitchToken={ready}
          access={<AccessSettings />}
          fleet={<FleetSettings />}
          knowledge={<KnowledgeSettings />}
          teamPairing={<TeamPairingSettings />}
          pcDesktop={<DesktopPage />}
        />
      )}

      {shown === "approvals" && <ApprovalQueuePane />}

      {shown === "status" && <StatusPage adapters={adapters} usage={usage} />}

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
      {shown === "mockups" && <MockupsPage />}
      {shown === "dashboard" &&
        (sessions === null ? (
          <div class="empty">{t("common.loading_short")}</div>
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
          <GlobalDock onSessions={() => setPicking(true)} active={page} onNavigate={setPage} />
        </div>
      )}
    </div>
  );
}
