import { t } from "../../../shared/i18n/index.ts";
import { tOverview } from "../i18n.ts";
import { Button, Chip } from "../../../shared/ui/index.ts";
import { StartGuide, FirstSuccessSignal } from "./StartGuide.tsx";
import { emptyText, showStartGuide } from "../domain/start-guide.ts";
import { topHit } from "../domain/content-hits.ts";
import { useOverviewFrame } from "../application/frame-context.ts";
import { ProjectsView } from "./ProjectsView.tsx";
import { HostsView } from "./HostsView.tsx";
import { OverviewCard } from "./OverviewCard.tsx";
import { OverviewDialogs } from "./OverviewDialogs.tsx";
import { OVERVIEW_VIEWS, OVERVIEW_VIEW_TITLE, type OverviewModel } from "../application/useOverview.ts";
import { deviceSession } from "../../../shared/session/device.ts";

export function DashboardView(m: OverviewModel) {
  const overviewFrame = useOverviewFrame();
  const {
    actionError,
    view,
    setOverviewView,
    projects,
    projectsWarning,
    withOverride,
    onOpen,
    hosts,
    setHostFilter,
    todayCost,
    showArchived,
    setShowArchived,
    setSelected,
    archivedCount,
    statusFilter,
    setStatusFilter,
    hostFilter,
    hostLabel,
    sessions,
    query,
    setQuery,
    contentHits,
    contentTotal,
    sorted,
    selected,
    selectedVisible,
    deleting,
    remove,
    probeAvailable,
    sections,
    quietShown,
    allRecent,
    setAllRecent,
    setQuietChoice,
    RECENT_LIMIT,
    SECTION_ORDER,
    SECTION_TITLE,
    pendingApprovals,
    onOpenApprovals,
    sessionKey,
    remoteHost,
  } = m;

  return (
    <div class="dashboard">
      {actionError && <div class="reply-error" role="alert">{actionError}</div>}
      {/* EPIC-P47 T47.1: ein Umschalter statt der rein informativen Host-Chips. */}
      <div class="overview-switch" role="tablist" aria-label={t("common.overview_view")}>
        {OVERVIEW_VIEWS.map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} class={`chip${view === v ? " active" : ""}`} data-testid="overview-switch-btn" onClick={() => setOverviewView(v)}>
            {OVERVIEW_VIEW_TITLE[v]}
          </button>
        ))}
      </div>
      {view === "projects" && <ProjectsView projects={projects} warning={projectsWarning} sessions={withOverride} />}
      {view === "discovery" && overviewFrame.shell.renderDiscovery({ onOpen })}
      {view === "hosts" && (
        <HostsView
          hosts={hosts}
          sessions={withOverride}
          onPick={(id) => {
            setHostFilter(id);
            setOverviewView("sessions");
          }}
        />
      )}
      {view === "sessions" && (
        <>
          <FirstSuccessSignal />
          <div class="dashboard-summary dim">
            {todayCost && <span>{t("common.today")} {todayCost}</span>}
            <button class={`chip ${showArchived ? "active" : ""}`} type="button" onClick={() => {
              setSelected(new Set());
              setShowArchived((on) => !on);
            }}>
              {showArchived ? t("common.actives") : `Archiv${archivedCount > 0 ? ` (${archivedCount})` : ""}`}
            </button>
            <Chip onClick={() => setOverviewView("discovery")}>
              {t("common.found")}
            </Chip>
          </div>
          {!showArchived && statusFilter !== "all" && statusFilter !== "recent" && (
            <Chip
              onClick={() => {
                deviceSession.remove("ancientvoid.overviewFilter");
                setStatusFilter("all");
              }}
              active
              class="status-filter"
              data-testid="status-filter"
            >
              {statusFilter === "waiting" ? t("common.only_waiting") : t("common.only_active")} ✕
            </Chip>
          )}
          {hostFilter && (
            <Chip onClick={() => setHostFilter(null)} active class="status-filter" data-testid="status-filter">
              {t("common.host_colon")} {hostLabel(hosts, hostFilter, t("common.this_machine"))} ✕
            </Chip>
          )}
          {(sessions.length > 4 || query !== "") && (
            <>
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
                const top = topHit(sorted, contentHits);
                if (top) location.hash = overviewFrame.hashes.session(top.session.id, remoteHost(top.session.hostId), top.hit.seq);
              }}
            />
            {query.trim().length >= 2 && (
              <div class="dim dash-content-note">
                {contentTotal === null
                  ? tOverview("overview.content_loading")
                  : contentTotal === 0
                    ? tOverview("overview.content_none")
                    : `${tOverview(contentTotal === 1 ? "overview.content_hits_one" : "overview.content_hits", { n: contentTotal })} ${tOverview(contentHits.size === 1 ? "overview.content_in_one" : "overview.content_in", { n: contentHits.size })} ${tOverview("overview.content_tail")}`}
              </div>
            )}
            </>
          )}
          {showArchived && sorted.length > 0 && (
            <div class="archive-actions">
              <Button size="sm" disabled={deleting} onClick={() => setSelected(
                selectedVisible.length === sorted.length ? new Set() : new Set(sorted.map(sessionKey)),
              )}>
                {selectedVisible.length === sorted.length ? t("common.clear_selection") : t("common.select_all_visible")}
              </Button>
              <Button size="sm" variant="danger" disabled={deleting || selectedVisible.length === 0} onClick={() => void remove(selectedVisible)}>
                {deleting ? t("common.deleting") : selectedVisible.length === 1 ? t("common.delete_one") : t("common.delete_n", { "n": selectedVisible.length })}
              </Button>
            </div>
          )}
          {sorted.length === 0 ? (
            showStartGuide({ total: withOverride.length, visible: sorted.length, query, hostFiltered: hostFilter !== null, showArchived, statusFilter }) ? (
              <StartGuide probeAvailable={probeAvailable} onOpen={onOpen} />
            ) : (
              <div class="ui-empty">{emptyText({ query, hostFiltered: Boolean(hostFilter), showArchived })}</div>
            )
          ) : (
            SECTION_ORDER.filter((key) => sections[key].length > 0).map((key) => {
                const folded = key === "zuletzt" /* i18n-ignore: Daten-Key */ && !showArchived && !quietShown;
                const list = folded ? [] : key === "zuletzt" /* i18n-ignore: Daten-Key */ && !showArchived && !allRecent && !query ? sections[key].slice(0, RECENT_LIMIT) : sections[key];
                const title = showArchived ? t("common.archive") : SECTION_TITLE[key];
                return (
                  <section key={key} class={`session-section section-${key}`} aria-label={title}>
                    <h2 class="section-title">
                      {key === "zuletzt" /* i18n-ignore: Daten-Key */ && !showArchived ? (
                        <button
                          class="section-fold"
                          type="button"
                          aria-expanded={!folded}
                          onClick={() => {
                            setQuietChoice(folded);
                          }}
                        >
                          <span class="section-fold-mark" aria-hidden="true" />
                          {title} <span class="dim num">{sections[key].length}</span>
                        </button>
                      ) : (
                        <>
                          {title} <span class="dim num">{sections[key].length}</span>
                        </>
                      )}
                      {key === "braucht" /* i18n-ignore: Daten-Key */ && pendingApprovals > 0 && onOpenApprovals && (
                        <button class="link-btn approval-link" type="button" data-shortcut="approvals.next" onClick={onOpenApprovals}>
                          {pendingApprovals} {pendingApprovals === 1 ? t("common.approval") : t("common.approvals")} {t("common.show_all")}
                        </button>
                      )}
                    </h2>
                    {list.map((s) => (
                      <OverviewCard key={sessionKey(s)} model={m} session={s} />
                    ))}
                    {list.length < sections[key].length && (
                      <Button onClick={() => setAllRecent(true)} class="more-sessions">
                        {t("common.all")} {sections[key].length} {t("common.show")}
                      </Button>
                    )}
                  </section>
                );
            })
          )}
          {/* Ohne Karte in „Du bist dran“ (Freigabe ohne sichtbare Session) bleibt der Weg zur Liste. */}
          {pendingApprovals > 0 && onOpenApprovals && sections.braucht.length === 0 && (
            <button class="approval-banner" type="button" data-shortcut="approvals.next" onClick={onOpenApprovals}>
              {pendingApprovals} {pendingApprovals === 1 ? t("common.approval_waits") : t("common.approvals_wait")} {t("common.waiting_for_you")}
            </button>
          )}
        </>
      )}
      <OverviewDialogs model={m} />
    </div>
  );
}
