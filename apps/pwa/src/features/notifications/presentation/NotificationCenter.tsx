import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import { useNotificationsFrame } from "../application/frame-context.ts";
import { useNotificationFeed } from "../application/use-notification-feed.ts";
import { groupNotifications, type FleetNotification } from "../domain/merge.ts";
import { SECTION_KEYS, defaultExpanded, sectionOf, type SectionKey } from "../domain/sections.ts";
import { urgencyOf } from "../domain/urgency.ts";
import { NotificationPanel } from "./NotificationPanel.tsx";
import { ToastStack } from "./ToastStack.tsx";
import { useOverlayFocus } from "./use-overlay-focus.ts";
import { tNotifications } from "../i18n.ts";

/** `corner`: the list column is folded away, so bell and gear sit in the window corner.
 * EPIC-P64 T64.4: `flow` — am PC mit sichtbarer Liste sitzt die Glocke als
 * Flusselement im Kopf der Listenspalte (App-Topbar), nicht als Overlay. */
export function NotificationCenter({ corner = false, flow = false }: { corner?: boolean; flow?: boolean }) {
  const notificationsFrame = useNotificationsFrame();
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState(() => notificationsFrame.marks.read());
  /** Nutzerwunsch 2026-11-18: einklappbare Abschnitte — Vorgabe beim Öffnen
   * (und bei Neuankünften im offenen Panel): nur Ungesehenes steht offen. */
  const [expanded, setExpanded] = useState<Record<SectionKey, boolean>>({ errors: true, questions: true, done: true, rest: true });
  // EPIC-P51 T51.6: Esc schließt das Panel, Fokus rein/Tab-Falle/zurück auf die Glocke.
  const closeBtn = useRef<HTMLButtonElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  /** T64.4: gemessene Panel-Position (nur Fluss-Modus). */
  const [panelPos, setPanelPos] = useState<{ top: string; left: string; width: string } | undefined>(undefined);
  const { ref: panelRef } = useOverlayFocus<HTMLDivElement>(open, { preferred: () => closeBtn.current });
  const openRef = useRef(false);
  const { items, toasts, setToasts, pendingApprovals, refreshPending, runAction } = useNotificationFeed(openRef);
  /** T65.4: Master-Schalter am Panel — persistiert wie die Tone-Einstellungen. */
  const [soundMuted, setSoundMuted] = useState(() => notificationsFrame.sound.isMuted());
  const toggleSoundMaster = () => {
    const next = !soundMuted;
    setSoundMuted(next);
    notificationsFrame.sound.setMuted(next);
  };
  const closePanel = () => {
    openRef.current = false;
    setOpen(false);
  };
  // Neu Angelangtes und frisch geladene Freigaben klappen Abschnitte auf,
  // solange das Panel offen ist — Ungesehenes und offene Fragen sollen nicht
  // hinter einem zugeklappten Kopf warten. Ein manueller Griff des Nutzers an
  // einen Kopf bleibt davon unberührt (aufgeklappt wird nur, nie zu).
  useEffect(() => {
    if (!open) return;
    setExpanded((prev) => {
      const want = defaultExpanded(items, read, pendingApprovals);
      const next: Record<SectionKey, boolean> = { ...prev };
      let changed = false;
      for (const key of SECTION_KEYS) {
        if (want[key] && !prev[key]) {
          next[key] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [items, open, read, pendingApprovals]);
  useEffect(() => {
    if (!open) return;
    return notificationsFrame.shell.registerShortcut("notifications.close", (e) => {
      e.preventDefault();
      closePanel();
    });
  }, [open]);

  const [beforeOpen, setBeforeOpen] = useState(read);
  const groups = groupNotifications(items);
  const rows = groups.map(group => group[0]!);
  const unread = rows.filter((n) => n.id > (read[n.hostId ?? ""] ?? 0)).length;

  /** EPIC-P64 T64.2: höchste offene Dringlichkeit steuert den Glow der Glocke. */
  const urgency = urgencyOf(items, read, pendingApprovals);

  const sections: Record<SectionKey, FleetNotification[]> = { errors: [], questions: [], done: [], rest: [] };
  for (const n of rows) sections[sectionOf(n, pendingApprovals)].push(n);
  const toggleSection = (key: SectionKey) =>
    setExpanded((prev) => {
      const next: Record<SectionKey, boolean> = { ...prev };
      next[key] = !prev[key];
      return next;
    });

  const openPanel = () => {
    setOpen((was) => {
      openRef.current = !was;
      return !was;
    });
    if (!openRef.current) return;
    setToasts([]);
    // EPIC-P64 T64.4/T64.5: im Fluss-Modus hängt das Panel gemessen unter der
    // Kopfzeile der Listenspalte — bündig mit den Session-Karten darunter
    // (Nutzerwunsch 27.11.2026: gleiche Breite und Kanten wie die Karten,
    // statt 380 px rechtsbündig unter der Glocke). Rect ist in Render-Px,
    // Inline-Styles in CSS-px — daher die Zoom-Division (--ui-zoom ist CSS
    // `zoom` auf <html>, Muster siehe 14-notifications.css).
    if (flow) {
      const zoom = Number(document.documentElement.style.getPropertyValue("--ui-zoom")) || 1;
      const bar = bellRef.current?.closest(".topbar")?.getBoundingClientRect();
      const rect = bar ?? bellRef.current?.getBoundingClientRect();
      if (rect) {
        // Nutzerfund 29.12.2026 (sim/P0062 V2): eine schmale Listenspalte
        // (Tablet ~200 px) quetschte das Panel bis zur Unlesbarkeit. Mindestens
        // 360 px, höchstens 420 px und nie über den Bildschirmrand hinaus.
        const viewport = window.innerWidth / zoom;
        const width = Math.min(Math.max(rect.width / zoom, 360), 420, viewport - 16);
        const left = Math.min(Math.max(8, rect.left / zoom), viewport - 8 - width);
        setPanelPos({
          top: `${Math.round(rect.bottom / zoom + 8)}px`,
          left: `${Math.round(Math.max(8, left))}px`,
          width: `${Math.round(width)}px`,
        });
      }
    }
    refreshPending();
    // Nutzerwunsch 2026-11-18: Einklapp-Vorgabe aus dem Ungesehenen ableiten —
    // zwingend vor dem Setzen der Read-Marks, danach wäre alles gesehen.
    setExpanded(defaultExpanded(items, read, pendingApprovals));
    setBeforeOpen(read);
    const marks = { ...read };
    for (const n of items) marks[n.hostId ?? ""] = Math.max(marks[n.hostId ?? ""] ?? 0, n.id);
    notificationsFrame.marks.save(marks);
    setRead(marks);
  };

  const goTo = (sessionId: string | null, hostId: string | null, kind: string | null) => {
    closePanel();
    if (sessionId) location.hash = notificationsFrame.shell.sessionHash(sessionId, hostId);
    // EPIC-P97: a message about this hub's machine belongs to its access view.
    else if (!hostId && kind?.startsWith("access.")) location.hash = "#/einstellungen/zugaenge";
  };
  const goToItem = (n: FleetNotification) => goTo(n.sessionId, n.hostId, n.kind);

  return (
      <>
      <button
        ref={bellRef}
        class={`notif-bell${corner ? " corner" : ""}${flow ? " flow" : ""}${urgency ? ` urgency-${urgency}` : ""}`}
        type="button"
        aria-label={unread > 0 ? tNotifications("notifications.unread_count", { "n": unread }) : t("notifications.title")}
        title={t("notifications.title")}
        onClick={openPanel}
      >
        🔔{unread > 0 && <span class="notif-count">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {/* sim/P0064: bei offenem Panel stehen dieselben Meldungen in der Liste —
       * der Toast-Stapel (Ebene über dem Panel) würde sie nur verdecken. */}
      <ToastStack
        toasts={open ? [] : toasts}
        onOpen={(toast) => goTo(toast.sessionId, toast.hostId, toast.kind)}
        onDismiss={(key) => setToasts((prev) => prev.filter((x) => x.key !== key))}
        onShowAll={openPanel}
      />
      {open && <div class="notif-backdrop window-backdrop" aria-hidden="true" onClick={closePanel} />}
      {open && (
        <NotificationPanel
          items={rows}
          counts={new Map(groups.map(group => [group[0]!.key, group.length]))}
          fresh={new Set(rows.filter(n => n.id > (beforeOpen[n.hostId ?? ""] ?? 0)).map(n => n.key))}
          sections={sections}
          expanded={expanded}
          corner={corner}
          flow={flow}
          panelPos={panelPos}
          panelRef={panelRef}
          closeBtn={closeBtn}
          soundMuted={soundMuted}
          onToggleSound={toggleSoundMaster}
          onToggleSection={toggleSection}
          onClose={closePanel}
          onOpen={goToItem}
          onAction={(n) => void runAction(n, goToItem)}
        />
      )}
    </>
  );
}
