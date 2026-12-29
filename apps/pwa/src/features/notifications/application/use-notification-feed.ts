/**
 * ADR-0015: Bestand und Toasts der Glocke. Polls the hub; the first load only
 * fills the list, so opening the app never replays old toasts.
 */
import { useEffect, useRef, useState } from "preact/hooks";
import { t, resolveNotificationTitle } from "../../../shared/i18n/index.ts";
import { useNotificationsFrame } from "./frame-context.ts";
import { applyNotificationPage, type FleetNotification } from "../domain/merge.ts";
import { soundCategoryOf } from "../domain/sound-category.ts";
import { APPROVAL_KINDS, hasApprovalCandidates } from "../domain/urgency.ts";
import { TOAST_MS, type Toast } from "../domain/toasts.ts";
import type { HubNotification } from "../domain/types.ts";
import { tNotifications } from "../i18n.ts";

const POLL_MS = 4000;
/** Verdeckt gedrosselt, nie gestoppt: Töne und Meldungen müssen auch ein verdecktes PC-Fenster erreichen. */
const HIDDEN_POLL_MS = 12_000;
const PEER_HIDDEN_POLL_MS = 30_000;
/** Ein Partner, dessen Abruf scheitert, pausiert — auch wenn die Flotte ihn noch als erreichbar führt. */
const PEER_PAUSE_MS = 30_000;
/** BUG-0049: nach einem kurzen Aussetzer wird auch die Rückkehr nicht angesagt. */
const LONG_OUTAGE_MS = 5000;

const hidden = () => document.visibilityState === "hidden";

/** Wiederholt `run`, nie überlappend; `now` zieht den nächsten Lauf vor. */
function repeat(run: () => Promise<void>, everyMs: () => number) {
  let alive = true;
  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const now = async () => {
    if (!alive || running) return;
    clearTimeout(timer);
    running = true;
    await run().catch(() => undefined);
    running = false;
    if (alive) timer = setTimeout(() => void now(), everyMs());
  };
  void now();
  return {
    now: () => void now(),
    stop: () => {
      alive = false;
      clearTimeout(timer);
    },
  };
}

/** `panelOpen`: bei offenem Panel wird die Pending-Menge immer verfeinert. */
export function useNotificationFeed(panelOpen: { current: boolean }) {
  const notificationsFrame = useNotificationsFrame();
  const [items, setItems] = useState<FleetNotification[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<ReadonlySet<string>>(new Set());
  /** T64.3: Spiegel des Bestands für den Poll (Hintergrund-Pending-Refresh),
   * ohne den Effect bei jeder Liste neu zu binden. */
  const itemsRef = useRef<FleetNotification[]>([]);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  // Per host (key "" = this hub): newest id seen; null = not loaded yet.
  const lastIds = useRef<Record<string, number | null>>({});

  const toast = (t: Toast) => {
    // sim/P0064: bei offenem Panel steht die Meldung schon in der Liste; ein Toast
    // käme sonst nach dem Schließen verspätet hoch.
    if (panelOpen.current) return;
    setToasts((prev) => [t, ...prev].slice(0, 4));
    setTimeout(() => setToasts((prev) => prev.filter((x) => x.key !== t.key)), TOAST_MS[t.level]);
  };
  const take = (hostId: string | null, page: { items: HubNotification[]; lastId: number }) => {
    const key = hostId ?? "";
    const known = lastIds.current[key] ?? null;
    const stamped = page.items.map((n) => ({
      ...n,
      hostId,
      key: `${key}#${n.id}`,
      title: hostId ? `${hostId} · ${resolveNotificationTitle(n)}` : resolveNotificationTitle(n),
    }));
    // BUG-0222: eine Seite, die ein überlappender Poll nochmal liefert, spielt
    // nichts nach — bereits Gesehenes (id <= known) wird gefiltert, der
    // Bestand behält jeden key genau einmal.
    const prev = itemsRef.current;
    const { added, next } = applyNotificationPage(prev, stamped, known);
    if (known !== null) {
      // T8.6: "Zug fertig" goes to the bell only — with many sessions its
      // toasts covered the controls at the top for seconds (P8 Messlauf).
      // EPIC-P65: der Sound dazu läuft trotzdem — pro neu ankommende Meldung
      // (nie beim Laden), Kategorie-Mapping im getesteten Modul, Rate-Limit im Modul.
      for (const n of [...added].reverse()) {
        const show = () => toast({ key: n.key, level: n.level, kind: n.kind, title: n.title, detail: n.detail, sessionId: n.sessionId, hostId });
        // Premortem P8-2: an approval decided meanwhile (e.g. a peer's
        // notification that arrived late) is no toast any more.
        if (APPROVAL_KINDS.has(n.kind))
          void notificationsFrame
            .api.forHost(hostId)
            .pendingApprovals()
            .then((pending) => {
              const istPending = pending.some((a) => a.sessionId === n.sessionId);
              if (istPending) show();
              const cat = soundCategoryOf({ ...n, pending: istPending });
              if (cat) void notificationsFrame.sound.playCategory(cat);
            })
            .catch(show);
        else {
          if (n.kind !== "session.turn_end") show();
          const cat = soundCategoryOf({ ...n, pending: false });
          if (cat) void notificationsFrame.sound.playCategory(cat);
        }
      }
    }
    // auch am 100er-Cap (gleiche Länge, neuer Kopf) wird die Liste neu gesetzt
    if (added.length > 0 || next.length > prev.length) {
      itemsRef.current = next;
      setItems(next);
    }
    lastIds.current[key] = Math.max(known ?? 0, page.lastId);
  };

  /** Nutzerfund 2026-11-15: „Braucht dich“ sichtbar halten — Fehler und offene
   * Fragen stehen angepinnt oben, der Rest darunter. Offen heißt: zu dieser
   * Session wartet wirklich noch eine Freigabe (geprüft gegen die
   * Warteschlange: eigener Hub aus dem Stand der Shell, Peers live). */
  const refreshPending = () => {
    const next = new Set<string>();
    const collect = (hostId: string | null) => (list: { sessionId: string }[]) => {
      for (const a of list) next.add(`${hostId ?? ""}#${a.sessionId}`);
    };
    collect(null)(notificationsFrame.hub.pendingSessions().map((sessionId) => ({ sessionId })));
    void Promise.all(
      notificationsFrame.hub.reachablePeers().map((h) => notificationsFrame.api.forHost(h).pendingApprovals().then(collect(h)).catch(() => undefined)),
    ).then(() =>
      setPendingApprovals((prev) => (prev.size === next.size && [...next].every((k) => prev.has(k)) ? prev : next)),
    );
  };

  useEffect(() => {
    let alive = true;
    const { api, hub } = notificationsFrame;
    // EPIC-P64 T64.3: offene Fragen werden im Hintergrund verfeinert — der action-Glow braucht die
    // Pending-Menge, auch wenn niemand das Panel offen hat. Nur mit Kandidaten im Bestand.
    const refine = () => {
      if (alive && (panelOpen.current || hasApprovalCandidates(itemsRef.current))) refreshPending();
    };

    // Eigene Meldungen warten nie auf einen Partner.
    const own = repeat(async () => {
      // Getrennt: die Shell prüft die Verbindung und meldet die Rückkehr.
      if (hub.connection() !== "connected") return;
      const page = await api.forHost(null).notifications(lastIds.current[""] ?? 0);
      // BUG-0226: eine offline nachgespielte Antwort ist kein erfolgreicher Poll — der Bestand bleibt stehen.
      if (!alive || page.cachedAt) return;
      take(null, page);
      refine();
    }, () => (hidden() ? HIDDEN_POLL_MS : POLL_MS));

    // EPIC-P6 T6.6: other hosts' notifications through this hub. A host that is away is not asked at
    // all; the overview shows its state. BUG-0222: one request per host at a time.
    const busy = new Set<string>();
    const pausedUntil = new Map<string, number>();
    const pollPeer = async (hostId: string) => {
      if (busy.has(hostId) || Date.now() < (pausedUntil.get(hostId) ?? 0)) return;
      busy.add(hostId);
      try {
        const page = await api.forHost(hostId).notifications(lastIds.current[hostId] ?? 0);
        if (alive) take(hostId, page);
      } catch {
        pausedUntil.set(hostId, Date.now() + PEER_PAUSE_MS);
      } finally {
        busy.delete(hostId);
      }
    };
    const peers = repeat(async () => {
      if (hub.connection() !== "connected") return;
      for (const hostId of hub.reachablePeers()) void pollPeer(hostId);
    }, () => (hidden() ? PEER_HIDDEN_POLL_MS : POLL_MS));

    // Die Trennung selbst zeigt der Verbindungshinweis der Shell, solange sie dauert — ein Toast
    // dazu wäre doppelt und läge am Handy über der Kopfzeile. Angesagt wird nur die Rückkehr.
    let downSince = hub.connection() === "connected" ? null : 0;
    let pendingKey = hub.pendingSessions().join();
    let peerKey = hub.reachablePeers().join();
    const onHub = () => {
      if (hub.connection() === "connected") {
        if (downSince !== null && Date.now() - downSince >= LONG_OUTAGE_MS)
          toast({ key: `hub-${Date.now()}`, level: "success", kind: null, title: tNotifications("notifications.hub_back"), detail: null, sessionId: null, hostId: null });
        downSince = null;
      } else downSince ??= Date.now();
      const nextPending = hub.pendingSessions().join();
      if (nextPending !== pendingKey) refine();
      pendingKey = nextPending;
      const nextPeers = hub.reachablePeers().join();
      if (nextPeers !== peerKey) peers.now();
      peerKey = nextPeers;
    };
    const offHub = hub.subscribe(onHub);
    const onVisible = () => {
      if (hidden()) return;
      own.now();
      peers.now();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      own.stop();
      peers.stop();
      offHub();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const runAction = async (n: FleetNotification, onDone: (n: FleetNotification) => void) => {
    if (!n.action) return;
    const item = itemsRef.current.find((i) => i.key === n.key);
    if (item) item.actionBusy = true;
    setItems([...itemsRef.current]);
    try {
      // EPIC-P67 T67.6: derselbe Endpunkt wie das Session-Menü — auf dem
      // Host der Benachrichtigung (Fleet-Hosts haben eigene Sessions).
      await notificationsFrame.api.forHost(n.hostId).runNotificationAction(n.action.path);
      onDone(n);
    } catch {
      // Fail loud (AGENTS.md): ein gescheiterter Aktionsruf darf nicht nur den
      // Knopf freigeben — der Nutzer sieht sonst nicht, dass nichts passierte.
      toast({ key: `action-${n.key}-${Date.now()}`, level: "error", kind: null, title: t("notifications.action_failed"), detail: n.title, sessionId: n.sessionId, hostId: n.hostId });
    } finally {
      const done = itemsRef.current.find((i) => i.key === n.key);
      if (done) done.actionBusy = false;
      setItems([...itemsRef.current]);
    }
  };

  return { items, itemsRef, toasts, setToasts, pendingApprovals, refreshPending, runAction };
}
