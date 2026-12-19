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
/** BUG-0049: a short blip (a few seconds) is no outage — announce "nicht erreichbar" (and later "wieder da") only after this many failed polls in a row. */
const HUB_DOWN_AFTER = 3;
const PEERS_REFRESH_MS = 60_000;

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
  const peers = useRef<string[]>([]);
  const failures = useRef(0);

  const toast = (t: Toast) => {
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
   * Session wartet wirklich noch eine Freigabe (live gegen die Freigabe-
   * Warteschlange geprüft, eigener Hub und Peers). */
  const refreshPending = () => {
    const next = new Set<string>();
    const collect = (hostId: string | null) => (list: { sessionId: string }[]) => {
      for (const a of list) next.add(`${hostId ?? ""}#${a.sessionId}`);
    };
    void Promise.all([
      notificationsFrame.api.forHost(null).pendingApprovals().then(collect(null)).catch(() => undefined),
      ...peers.current.map((h) => notificationsFrame.api.forHost(h).pendingApprovals().then(collect(h)).catch(() => undefined)),
    ]).then(() =>
      setPendingApprovals((prev) => (prev.size === next.size && [...next].every((k) => prev.has(k)) ? prev : next)),
    );
  };

  useEffect(() => {
    let alive = true;
    const loadPeers = () =>
      notificationsFrame
        .api.peerHostIds()
        .then((list) => (peers.current = list))
        .catch(() => undefined);
    // BUG-0222: nie zwei Polls gleichzeitig — ein träger Peer macht einen
    // Poll länger als POLL_MS; überlappende Antworten würden dieselben
    // Meldungen nachspielen. Der nächste Tick holt nach, was diese Runde
    // verpasst (der Cursor steht ja erst nach der Antwort).
    let polling = false;
    const poll = async () => {
      if (polling) return;
      polling = true;
      try {
        try {
          const page = await notificationsFrame.api.forHost(null).notifications(lastIds.current[""] ?? 0);
          if (!alive) return;
          if (page.cachedAt) {
            // BUG-0226: der Service Worker spielt offline die zuletzt gespeicherte
            // Antwort als 200 nach — das ist kein erfolgreicher Poll. Der Bestand
            // bleibt stehen, der Ausfall zählt sichtbar wie ein toter Hub.
            failures.current += 1;
            if (failures.current === HUB_DOWN_AFTER) {
              toast({ key: `hub-${Date.now()}`, level: "warning", kind: null, title: tNotifications("notifications.hub_down"), detail: tNotifications("notifications.hub_down_detail"), sessionId: null, hostId: null });
            }
          } else {
            if (failures.current >= HUB_DOWN_AFTER) toast({ key: `hub-${Date.now()}`, level: "success", kind: null, title: tNotifications("notifications.hub_back"), detail: null, sessionId: null, hostId: null });
            failures.current = 0;
            take(null, page);
          }
        } catch {
          if (!alive) return;
          failures.current += 1;
          if (failures.current === HUB_DOWN_AFTER) {
            toast({ key: `hub-${Date.now()}`, level: "warning", kind: null, title: tNotifications("notifications.hub_down"), detail: tNotifications("notifications.hub_down_detail"), sessionId: null, hostId: null });
          }
        }
        // EPIC-P6 T6.6: other hosts' notifications through this hub. A host
        // that is away stays quiet here — the overview shows its state.
        await Promise.all(
          peers.current.map((hostId) =>
            notificationsFrame.api.forHost(hostId)
              .notifications(lastIds.current[hostId] ?? 0)
              .then((page) => alive && take(hostId, page))
              .catch(() => undefined),
          ),
        );
        // EPIC-P64 T64.3: offene Fragen werden im Hintergrund verfeinert — der
        // action-Glow braucht die Pending-Menge, auch wenn niemand das Panel
        // offen hat. Nur mit Kandidaten im Bestand (kein API-Ruf je 4 s ohne
        // Anlass); bei offenem Panel wie bisher immer (feinere Liste).
        if (alive && (panelOpen.current || hasApprovalCandidates(itemsRef.current))) refreshPending();
      } finally {
        polling = false;
      }
    };
    void loadPeers().then(() => poll());
    const timer = setInterval(() => void poll(), POLL_MS);
    const peerTimer = setInterval(() => void loadPeers(), PEERS_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
      clearInterval(peerTimer);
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
