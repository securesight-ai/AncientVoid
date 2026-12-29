import { useEffect, useRef, useState } from "preact/hooks";
import { Button, Chip, Sheet } from "../../../shared/ui/index.ts";
import { compareByActivity } from "../application/session-list.ts";
import type { OverviewSession } from "../application/ports.ts";
import { SECTION_ORDER, SECTION_TITLE, type Section } from "../application/queue.ts";
import { useOverview, type OverviewProps } from "../application/useOverview.ts";
import { cardTarget, stableOrder } from "../domain/card-grid.ts";
import { matchesSession } from "../domain/match.ts";
import { t, tOverview } from "../i18n.ts";
import { OverviewCard } from "./OverviewCard.tsx";
import { OverviewDialogs } from "./OverviewDialogs.tsx";

type Group = "alle" | Section;
/** So viele Karten stehen sofort da; der Rest kommt auf Knopfdruck. Der Filter sucht immer in allen. */
const FIRST_CARDS = 60;

const composing = (e: KeyboardEvent) => e.isComposing || e.keyCode === 229;

export interface SessionsModalProps extends OverviewProps {
  onClose: () => void;
  onNew: () => void;
  /** Nummer des Fensters, in dem die gewählte Session erscheint; `null` ohne Raster oder bei nur einem Fenster. */
  targetNo: number | null;
}

/**
 * EPIC-P128 T128.3: alle Sessions als Kartenraster über dem Arbeitsplatz. Die Karten sind dieselben wie in der Liste.
 * Wo eine gewählte Session erscheint, entscheidet `onOpen`; das Modal nennt das Ziel nur.
 */
export function SessionsModal({ onClose, onNew, targetNo, ...overview }: SessionsModalProps) {
  const model = useOverview(overview, { embedded: true });
  const { query, setQuery, sections, withOverride, archivedCount, pendingApprovals, onOpenApprovals } = model;
  const [group, setGroup] = useState<Group>("alle");
  const [withArchive, setWithArchive] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLDivElement>(null);

  const archived = withArchive && (group === "alle" || group === "zuletzt")
    ? withOverride.filter((s) => s.archived === true && matchesSession(s, query.trim())).sort(compareByActivity)
    : [];
  const byKey = new Map([...model.sorted, ...archived].map((s) => [model.sessionKey(s), s]));
  const sichtbar = model.sectionOrder ?? SECTION_ORDER;
  const visible = group === "alle" ? sichtbar.filter((key) => !model.foldedSection(key)) : [group];
  const wanted = [...visible.flatMap((section) => sections[section]), ...archived].map(model.sessionKey);
  // Die Reihenfolge gilt je Ansicht: Suchtext, Gruppe oder Archiv geändert → neu sortiert, sonst bleibt jede Karte stehen.
  const view = JSON.stringify([query.trim(), group, visible, withArchive]);
  const shown = useRef<{ view: string; keys: string[] }>({ view, keys: [] });
  const keys = stableOrder(shown.current.view === view ? shown.current.keys : [], wanted, new Set(byKey.keys()));
  shown.current = { view, keys };
  const cards = (showAll ? keys : keys.slice(0, FIRST_CARDS)).map((key) => byKey.get(key)!);

  // Verschwindet die Karte mit dem Fokus (archiviert, gelöscht), bliebe er sonst außerhalb des Dialogs hängen.
  useEffect(() => {
    if (document.activeElement === document.body) grid.current?.closest<HTMLElement>("[role=dialog]")?.focus();
  }, [keys.length]);

  const openers = () => [...(grid.current?.querySelectorAll<HTMLElement>(".session-open") ?? [])];
  const focusCard = (el: HTMLElement | undefined) => {
    el?.focus();
    el?.closest(".session-card")?.scrollIntoView?.({ block: "nearest" });
  };
  // Der Klick trägt Strg mit: die Karte entscheidet damit selbst über das zusätzliche Fenster.
  const press = (el: HTMLElement | undefined, e: KeyboardEvent) => {
    if (!el) return;
    e.preventDefault();
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: e.ctrlKey || e.metaKey }));
  };

  const onFieldKey = (e: KeyboardEvent) => {
    if (composing(e)) return;
    if (e.key === "Enter" && query.trim()) press(openers()[0], e);
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      focusCard(openers()[0]);
    }
  };
  // Vor der Karte: deren eigene Pfeiltasten laufen über alle Karten im Dokument, auch die der Liste dahinter.
  const onGridKey = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (composing(e) || e.altKey || el.closest("input, textarea, select, [role=menu]")) return;
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && el.matches(".session-open")) return press(el, e);
    const all = openers();
    const at = all.findIndex((opener) => opener.closest(".session-card")?.contains(el));
    if (at < 0 || !["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const boxes = all.map((opener) => opener.closest(".session-card")!.getBoundingClientRect());
    const next = cardTarget(boxes, at, e.key);
    if (next !== null) focusCard(all[next]);
    else if (e.key === "ArrowUp") field.current?.focus();
  };
  // Erst der Filter, dann das Modal: ein behandeltes Escape schließt das Blatt nicht (Sheet prüft defaultPrevented).
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (composing(e)) return e.stopPropagation();
    if (!query) return;
    e.preventDefault();
    setQuery("");
    field.current?.focus();
  };

  const waiting = sections.braucht.length;
  return (
    <>
      <Sheet
        open
        variant="modal"
        label={t("common.sessions_cap")}
        onClose={onClose}
        class="sessions-modal"
        testid="sessions-modal"
        // Am Touchgerät öffnet die Bildschirmtastatur erst beim Tipp ins Feld.
        preferred={() => (matchMedia("(pointer: coarse)").matches ? openers()[0] ?? null : field.current)}
      >
        <div class="sessions-modal-body" onKeyDown={onKey}>
          <header class="sessions-modal-head">
            <span class="brand-cube" aria-hidden="true" />
            <div class="sessions-modal-title">
              <h2>{t("common.sessions_cap")}</h2>
              <p class="dim" role="status">
                {targetNo !== null && <span data-testid="sessions-modal-target">{tOverview("overview.modal_target", { n: targetNo })}</span>}
                {waiting > 0 && <strong>{waiting === 1 ? tOverview("overview.modal_waiting_one") : tOverview("overview.modal_waiting", { n: waiting })}</strong>}
              </p>
            </div>
            <Button onClick={onNew}>{t("common.new_session")}</Button>
            <button type="button" class="sessions-modal-close" aria-label={t("common.close")} title={t("common.close")} onClick={onClose}>×</button>
          </header>
          <div class="sessions-modal-bar">
            <input
              ref={field}
              class="dashboard-search"
              type="search"
              aria-label={t("common.filter_sessions")}
              placeholder={tOverview("overview.modal_filter")}
              value={query}
              onInput={(e) => setQuery(e.currentTarget.value)}
              onKeyDown={onFieldKey}
            />
            <div class="sessions-modal-groups" role="group" aria-label={tOverview("overview.modal_group")}>
              <Chip active={group === "alle"} onClick={() => setGroup("alle")}>
                {t("common.all")} <span class="num">{model.sorted.length}</span>
              </Chip>
              {sichtbar.map((key) => (
                <div class="session-group-choice" key={key}>
                  <Chip active={group === key} onClick={() => setGroup(group === key ? "alle" : key)}>
                    {SECTION_TITLE[key]} <span class="num">{sections[key].length}</span>
                  </Chip>
                  {group === "alle" && !query.trim() && sections[key].length > 0 && (
                    <button class="section-fold" type="button" aria-label={SECTION_TITLE[key]}
                      aria-expanded={!model.foldedSection(key)} onClick={() => model.toggleSection(key)}>
                      <span class="section-fold-mark" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {archivedCount > 0 && (
              <Chip active={withArchive} onClick={() => setWithArchive((on) => !on)}>
                {tOverview("overview.modal_archive")} <span class="num">{archivedCount}</span>
              </Chip>
            )}
          </div>
          {model.actionError && <div class="reply-error" role="alert">{model.actionError}</div>}
          {pendingApprovals > 0 && onOpenApprovals && (
            <button class="approval-banner" type="button" data-shortcut="approvals.next" onClick={onOpenApprovals}>
              {pendingApprovals} {pendingApprovals === 1 ? t("common.approval_waits") : t("common.approvals_wait")}
            </button>
          )}
          {cards.length === 0 && (group !== "alle" || !model.sorted.length) && <div class="ui-empty">{overview.sessions.length === 0 ? t("common.no_sessions") : tOverview("overview.modal_no_match")}</div>}
          <div ref={grid} class="sessions-modal-grid" onKeyDownCapture={onGridKey}>
            {cards.map((s: OverviewSession) => <OverviewCard key={model.sessionKey(s)} model={model} session={s} />)}
          </div>
          {cards.length < keys.length && <Button onClick={() => setShowAll(true)}>{tOverview("overview.modal_all", { n: keys.length })}</Button>}
        </div>
      </Sheet>
      <OverviewDialogs model={model} />
    </>
  );
}
