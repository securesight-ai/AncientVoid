import { useState } from "preact/hooks";
import { PaketEntscheidung } from "./PaketEntscheidung.tsx";
import type { Ref } from "preact";
import { t } from "../../../shared/i18n/index.ts";
import { fmtDate } from "../../../shared/i18n/format.ts";
import { Button } from "../../../shared/ui/index.ts";
import { SECTION_KEYS, type SectionKey } from "../domain/sections.ts";
import type { FleetNotification } from "../domain/merge.ts";
import { tNotifications } from "../i18n.ts";

function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return tNotifications("notifications.now");
  if (seconds < 3600) return tNotifications("notifications.minutes_ago", { "n": Math.floor(seconds / 60) });
  if (seconds < 86_400) return tNotifications("notifications.hours_ago", { "n": Math.floor(seconds / 3600) });
  return fmtDate(iso);
}

/** Nutzerwunsch 2026-11-20: vier Abschnitte mit fester Farbbedeutung —
 * Fehler (rot), Rückfrage (blau), Fertig (grün), Sonstiges (gelb); die Farbe
 * trägt die CSS-Klasse je Abschnitt (14-notifications.css). */
const SECTION_LABEL: Record<SectionKey, string> = { errors: t("notifications.section_errors"), questions: t("notifications.section_question"), done: tNotifications("notifications.section_done"), rest: t("notifications.section_rest") };
function NotificationRow({ n, onOpen, onAction, pakete, count, fresh }: { count: number; fresh: boolean; pakete: boolean; n: FleetNotification; onOpen: (n: FleetNotification) => void; onAction: (n: FleetNotification) => void }) {
  return (
    <div class={`notif-item ${n.level}`}>
      <button class="notif-item-main" type="button" onClick={() => onOpen(n)}>
        <span>{fresh && <strong class="notif-new">{tNotifications("notifications.fresh")}</strong>}{n.title}</span>
        {n.detail && <span class="notif-item-detail">{n.detail}</span>}
        <span class="notif-item-time">{count > 1 && <b class="notif-repeat">{count}× · </b>}{timeAgo(n.createdAt)}</span>
      </button>
      {pakete && <PaketEntscheidung />}
      {n.level === "error" && (
        <details class="notif-analysis">
          <summary>{tNotifications("notifications.analyze")}</summary>
          <small>{n.kind} · {fmtDate(n.createdAt)}</small>
          {n.kind === "provider.error" && <p>{tNotifications("notifications.provider")}</p>}
          {n.kind.startsWith("session.recovery") && <p>{tNotifications("notifications.recovery")}</p>}
          {n.kind === "operation.rejected_changed" && <p>{tNotifications("notifications.approval")}</p>}
          <p>{tNotifications("notifications.diagnose")}</p>
          <label>
            {tNotifications("notifications.for_chat")}
            <textarea rows={5} readOnly onFocus={event => event.currentTarget.select()}
              value={tNotifications("notifications.help_prompt", { time: n.createdAt })} />
          </label>
        </details>
      )}
      {n.action && (
        <Button class="notif-item-action" disabled={n.actionBusy} onClick={() => onAction(n)}>
          {n.actionBusy ? t("common.running") : n.action.label}
        </Button>
      )}
    </div>
  );
}

interface PanelProps {
  items: FleetNotification[];
  counts: ReadonlyMap<string, number>;
  fresh: ReadonlySet<string>;
  sections: Record<SectionKey, FleetNotification[]>;
  expanded: Record<SectionKey, boolean>;
  corner: boolean;
  flow: boolean;
  panelPos: { top: string; left: string; width: string } | undefined;
  panelRef: Ref<HTMLDivElement>;
  closeBtn: Ref<HTMLButtonElement>;
  soundMuted: boolean;
  onToggleSound: () => void;
  onToggleSection: (key: SectionKey) => void;
  onClose: () => void;
  onOpen: (n: FleetNotification) => void;
  onAction: (n: FleetNotification) => void;
}

export function NotificationPanel({ items, counts, fresh, sections, expanded, corner, flow, panelPos, panelRef, closeBtn, soundMuted, onToggleSound, onToggleSection, onClose, onOpen, onAction }: PanelProps) {
  const [onlyNew, setOnlyNew] = useState(false);
  return (
    <div
      class={`notif-panel${corner ? " corner" : ""}${flow ? " flow" : ""}`}
      {...(flow && panelPos ? { style: panelPos } : {})}
      role="dialog"
      aria-label={t("notifications.title")}
      ref={panelRef}
      tabIndex={-1}
    >
      <div class="notif-panel-head">
        <strong>{t("notifications.title")}</strong>
        <Button
          icon
          onClick={onToggleSound}
          aria-pressed={soundMuted}
          aria-label={tNotifications("notifications.sound_toggle")}
          title={tNotifications("notifications.sound_toggle_hint")}
          data-testid="notif-sound-toggle"
        >
          {soundMuted ? "🔇" : "🔊"}
        </Button>
        <Button ref={closeBtn} icon onClick={onClose} aria-label={t("notifications.close")} title={t("notifications.close")}>
          ✕
        </Button>
      </div>
      {items.length === 0 ? (
        <div class="ui-empty">{tNotifications("notifications.empty")}</div>
      ) : (
        <>
          <div class="notif-filters">
            <button type="button" aria-pressed={!onlyNew} onClick={() => setOnlyNew(false)}>
              {tNotifications("notifications.all_groups", { n: items.length })}
            </button>
            <button type="button" aria-pressed={onlyNew} onClick={() => setOnlyNew(true)}>
              {tNotifications("notifications.new_groups", { n: fresh.size })}
            </button>
          </div>
          {onlyNew && !fresh.size && <div class="ui-empty">{tNotifications("notifications.caught_up")}</div>}
          {SECTION_KEYS.map((key) => {
            const list = sections[key].filter(n => !onlyNew || fresh.has(n.key));
            if (list.length === 0) return null;
            return (
              <section key={key} class={`notif-section ${key}`} aria-label={SECTION_LABEL[key]}>
                {/* Nutzerwunsch 2026-11-18: ganze Kopfzeile klappt den Abschnitt
                 * (Muster .section-fold der Übersicht, EPIC-P43 T43.3). */}
                <h3 class="section-title">
                  <button class="section-fold" type="button" aria-expanded={expanded[key]} onClick={() => onToggleSection(key)}>
                    <span class="section-fold-mark" aria-hidden="true" />
                    {SECTION_LABEL[key]} <span class="dim num">{list.length}</span>
                  </button>
                </h3>
                {expanded[key] && list.map((n) => <NotificationRow count={counts.get(n.key) ?? 1} fresh={fresh.has(n.key)} pakete={n === items.find(i => i.hostId === null && i.kind === "netz.pakete")} key={n.key} n={n} onOpen={onOpen} onAction={onAction} />)}
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
