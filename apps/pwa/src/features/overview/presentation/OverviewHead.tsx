import { useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import { Chip } from "../../../shared/ui/index.ts";
import { useOverviewFrame } from "../application/frame-context.ts";
import { OVERVIEW_VIEWS, OVERVIEW_VIEW_TITLE, type OverviewModel } from "../application/useOverview.ts";
import { topHit } from "../domain/content-hits.ts";
import { isOverviewSortierung, type OverviewSortierung } from "../domain/sortierung.ts";
import { tOverview } from "../i18n.ts";

/**
 * EPIC-P128 T128.23: Kopf der Übersicht in einer Zeile. Sie nennt, was gerade gezeigt wird; Ansichten, Archiv, Gefunden,
 * Reihenfolge (P0079) und Filter klappen beim Überfahren auf, per Schalter dauerhaft (70-fold.css). Ein Filtertext hält sie offen.
 */
export function OverviewHead({ model: m, sort }: { model: OverviewModel; sort: { sortierung: OverviewSortierung; setSortierung(wahl: OverviewSortierung): void } }) {
  const overviewFrame = useOverviewFrame();
  const { view, setOverviewView, showArchived, query, setQuery, contentHits, contentTotal, archivedCount } = m;
  const [pinned, setPinned] = useState(() => overviewFrame.prefs.headOpen());
  const [muted, setMuted] = useState(false);
  const open = pinned || query !== "";
  const current = view === "discovery" ? t("common.found") : view === "sessions" && showArchived ? t("common.archive") : OVERVIEW_VIEW_TITLE[view];
  const toggle = () => {
    overviewFrame.prefs.setHeadOpen(!open);
    setPinned(!open);
    setMuted(open);
    if (open) setQuery("");
  };
  return (
    <div class={`overview-head fold${open ? " open" : ""}${muted ? " muted" : ""}`} onPointerLeave={() => setMuted(false)} onFocusOut={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setMuted(false); }}>
      <div class="overview-head-row">
        <button type="button" class="fold-toggle" data-testid="overview-fold" aria-expanded={open} aria-controls="overview-head-panel"
          aria-label={`${current} · ${tOverview(open ? "overview.head_hide" : "overview.head_show")}`}
          onClick={toggle}>
          <span class="section-fold-mark" aria-hidden="true" />
          {current}
        </button>
        {view === "sessions" && m.todayCost && <span class="dim">{t("common.today")} {m.todayCost}</span>}
      </div>
      <div class="fold-panel" id="overview-head-panel">
        {/* EPIC-P47 T47.1: ein Umschalter statt der rein informativen Host-Chips. */}
        <div class="overview-switch" role="tablist" aria-label={t("common.overview_view")}>
          {OVERVIEW_VIEWS.map((v) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} class={`chip${view === v ? " active" : ""}`} data-testid="overview-switch-btn" onClick={() => setOverviewView(v)}>
              {OVERVIEW_VIEW_TITLE[v]}
            </button>
          ))}
        </div>
        {view === "sessions" && (
          <div class="dashboard-summary dim">
            <button class={`chip ${showArchived ? "active" : ""}`} type="button" onClick={() => {
              m.setSelected(new Set());
              m.setShowArchived((on) => !on);
            }}>
              {showArchived ? t("common.actives") : `Archiv${archivedCount > 0 ? ` (${archivedCount})` : ""}`}
            </button>
            <Chip onClick={() => setOverviewView("discovery")}>
              {t("common.found")}
            </Chip>
          </div>
        )}
        {((view === "sessions" && !showArchived) || view === "projects") && (
          <label class="overview-sort dim">
            {tOverview("overview.sort")}
            <select
              value={sort.sortierung}
              data-testid="overview-sort"
              onChange={(e) => {
                const wahl = (e.target as HTMLSelectElement).value;
                if (isOverviewSortierung(wahl)) sort.setSortierung(wahl);
              }}
            >
              <option value="geaendert">{tOverview("overview.sort_changed")}</option>
              <option value="stand">{tOverview("overview.sort_stand")}</option>
            </select>
          </label>
        )}
        {view === "sessions" && (m.sessions.length > 4 || query !== "") && (
          <input
            class="dashboard-search"
            type="search"
            placeholder={t("common.filter_sessions_placeholder")}
            aria-label={t("common.filter_sessions")}
            value={query}
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              const top = topHit(m.sorted, contentHits);
              if (top) location.hash = overviewFrame.hashes.session(top.session.id, m.remoteHost(top.session.hostId), top.hit.seq);
            }}
          />
        )}
        {view === "sessions" && query.trim().length >= 2 && (
          <div class="dim dash-content-note">
            {contentTotal === null
              ? tOverview("overview.content_loading")
              : contentTotal === 0
                ? tOverview("overview.content_none")
                : `${tOverview(contentTotal === 1 ? "overview.content_hits_one" : "overview.content_hits", { n: contentTotal })} ${tOverview(contentHits.size === 1 ? "overview.content_in_one" : "overview.content_in", { n: contentHits.size })} ${tOverview("overview.content_tail")}`}
          </div>
        )}
      </div>
    </div>
  );
}
