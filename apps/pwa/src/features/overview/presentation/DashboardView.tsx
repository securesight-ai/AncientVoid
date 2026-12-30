import { t } from "../../../shared/i18n/index.ts";
import { Button, Chip } from "../../../shared/ui/index.ts";
import { StartGuide, FirstSuccessSignal } from "./StartGuide.tsx";
import { emptyText, showStartGuide } from "../domain/start-guide.ts";
import { useOverviewFrame } from "../application/frame-context.ts";
import { ProjectsView } from "./ProjectsView.tsx";
import { HostsView } from "./HostsView.tsx";
import { OverviewCard } from "./OverviewCard.tsx";
import { OverviewHead } from "./OverviewHead.tsx";
import { OverviewDialogs } from "./OverviewDialogs.tsx";
import type { OverviewModel } from "../application/useOverview.ts";
import { useOverviewSort } from "../application/use-overview-sort.ts";
import { tOverview } from "../i18n.ts";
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
    showArchived,
    setSelected,
    statusFilter,
    setStatusFilter,
    hostFilter,
    hostLabel,
    query,
    sorted,
    selected,
    selectedVisible,
    deleting,
    remove,
    probeAvailable,
    sections,
    foldedSection,
    allRecent,
    setAllRecent,
    toggleSection,
    RECENT_LIMIT,
    SECTION_ORDER,
    SECTION_TITLE,
    sectionOrder = SECTION_ORDER,
    moveSection,
    pendingApprovals,
    onOpenApprovals,
    sessionKey,
    remoteHost,
  } = m;
  const sort = useOverviewSort(overviewFrame.prefs);
  // P0079: „Zuletzt geändert“ zeigt eine Liste, neueste Änderung oben; das Archiv bleibt, wie es ist. Was auf den Menschen
  // wartet und was er angeheftet hat, steht auch hier als Gruppe oben und wird nie gekürzt (V5).
  const flach = sort.sortierung === "geaendert" && !showArchived;
  const gruppen = flach ? sectionOrder.filter((key) => key === "braucht" /* i18n-ignore: Daten-Key */ || key === "pins") : sectionOrder;
  const oben = new Set(flach ? gruppen.flatMap((key) => sections[key].map(sessionKey)) : []);
  const rest = sorted.filter((s) => !oben.has(sessionKey(s)));
  const flachListe = allRecent || query.trim() ? rest : rest.slice(0, RECENT_LIMIT);

  return (
    <div class="dashboard">
      {actionError && <div class="reply-error" role="alert">{actionError}</div>}
      <OverviewHead model={m} sort={sort} />
      {view === "projects" && <ProjectsView projects={projects} warning={projectsWarning} sessions={withOverride} sortierung={sort.sortierung} />}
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
            <>
            {gruppen.filter((key) => sections[key].length > 0).map((key) => {
                const folded = foldedSection(key);
                const list = folded ? [] : key === "zuletzt" /* i18n-ignore: Daten-Key */ && !showArchived && !allRecent && !query ? sections[key].slice(0, RECENT_LIMIT) : sections[key];
                const title = showArchived ? t("common.archive") : SECTION_TITLE[key];
                return (
                  <section key={key} class={`session-section section-${key}`} aria-label={title}>
                    <h2 class="section-title">
                      {!showArchived && !query.trim() ? (
                        <button
                          class="section-fold"
                          type="button"
                          aria-expanded={!folded}
                          onClick={() => {
                            toggleSection(key);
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
                      {!showArchived && !query.trim() && !flach && moveSection ? (
                        <span class="section-move">
                          <button class="section-move-up" type="button" title="eine Stelle hoeher" aria-label={SECTION_TITLE[key] + " hoeher"} /* i18n-ignore: Reihenfolge der Gruppen */ onClick={() => moveSection(key, -1)}>
                            ↑
                          </button>
                          <button class="section-move-down" type="button" title="eine Stelle tiefer" aria-label={SECTION_TITLE[key] + " tiefer"} /* i18n-ignore: Reihenfolge der Gruppen */ onClick={() => moveSection(key, 1)}>
                            ↓
                          </button>
                        </span>
                      ) : null}
                      {key === "braucht" /* i18n-ignore: Daten-Key */ && pendingApprovals > 0 && onOpenApprovals && (
                        <button class="link-btn approval-link" type="button" data-shortcut="approvals.next" onClick={onOpenApprovals}>
                          {pendingApprovals} {pendingApprovals === 1 ? t("common.approval") : t("common.approvals")} {t("common.show_all")}
                        </button>
                      )}
                    </h2>
                    {list.map((s) => (
                      <OverviewCard key={sessionKey(s)} model={m} session={s} section={key} />
                    ))}
                    {!folded && list.length < sections[key].length && (
                      <Button onClick={() => setAllRecent(true)} class="more-sessions">
                        {t("common.all")} {sections[key].length} {t("common.show")}
                      </Button>
                    )}
                  </section>
                );
            })}
            {flach && rest.length > 0 && (
              <section class="session-section" aria-label={tOverview("overview.sort_changed")}>
                <h2 class="section-title">
                  {tOverview("overview.sort_changed")} <span class="dim num">{rest.length}</span>
                </h2>
                {flachListe.map((s) => (
                  <OverviewCard key={sessionKey(s)} model={m} session={s} />
                ))}
                {flachListe.length < rest.length && (
                  <Button onClick={() => setAllRecent(true)} class="more-sessions">
                    {t("common.all")} {rest.length} {t("common.show")}
                  </Button>
                )}
              </section>
            )}
            </>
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
