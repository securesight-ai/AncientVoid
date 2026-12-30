import { useMemo } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import { Card, EmptyState } from "../../../shared/ui/index.ts";
import type { OverviewProject, OverviewSession } from "../application/ports.ts";
import { useOverviewFrame } from "../application/frame-context.ts";
import { lastActivityAt } from "../application/session-list.ts";
import { mergeSide } from "../domain/side-runs.ts";
import { blockedTitles, projectRank, standCounts, type StandCounts } from "../domain/stand.ts";
import { rankProjects, type OverviewSortierung } from "../domain/sortierung.ts";
import { tOverview, type OverviewI18nKey } from "../i18n.ts";
import { SideMarks } from "./SideMarks.tsx";

const GROUP_KEY = {
  blocked: "overview.stand_group_blocked",
  running: "overview.stand_group_running",
  unfinished: "overview.stand_group_unfinished",
  done: "overview.stand_group_done",
} as const satisfies Record<keyof StandCounts, OverviewI18nKey>;
const GROUPS: readonly (keyof typeof GROUP_KEY)[] = ["blocked", "running", "unfinished", "done"];

export function ProjectsView({
  projects,
  warning,
  sessions,
  sortierung,
}: {
  projects: OverviewProject[] | null;
  warning: string;
  sessions: OverviewSession[];
  sortierung: OverviewSortierung;
}) {
  const overviewFrame = useOverviewFrame();
  // Entscheidung 2 (Nutzer, 23.12.2026) gilt unter „Nach Stand“: erst die höchste Gruppe ihrer Sessions — Blockiert, Läuft,
  // Unfertig, Fertig, Still —, darin nach letzter Aktivität. Standard seit P0079 (30.12.): allein die letzte Aktivität.
  const ranked = useMemo(() => {
    // Die letzte Aktivität, nicht updatedAt: das setzt der Hub auch beim Wiederanlauf neu (P0080).
    const lastActivity = (own: readonly OverviewSession[]) => Math.max(0, ...own.map((s) => Date.parse(lastActivityAt(s))));
    const items = (projects ?? []).map((project) => ({ project, own: sessions.filter((s) => s.archived !== true && s.project === project.path) }));
    return rankProjects(items, sortierung, (item) => projectRank(item.own), (item) => lastActivity(item.own));
  }, [projects, sessions, sortierung]);
  if (warning) {
    return (
      <div class="reply-error" role="alert">
        {warning}
      </div>
    );
  }
  if (projects === null) return <EmptyState text="Projekte laden…" />;
  if (projects.length === 0) return <EmptyState text={t("common.no_projects")} />;
  return (
    <section class="session-section" aria-label={t("common.projects")}>
      <h2 class="section-title">
        {t("common.projects")} <span class="dim">{projects.length}</span>
      </h2>
      {ranked.map(({ project: p, own }) => {
        const n = own.length;
        const counts = standCounts(own);
        const countText = GROUPS.filter((group) => counts[group] > 0)
          .map((group) => `${counts[group]} ${tOverview(GROUP_KEY[group])}`)
          .join(" · ");
        const { titles, more } = blockedTitles(own);
        const blockedText = [
          ...titles,
          ...(more > 0 ? [tOverview(more === 1 ? "overview.stand_blocked_more_one" : "overview.stand_blocked_more", { n: more })] : []),
        ].join(" · ");
        return (
          <Card key={p.path} class="project-card">
            <button class="session-open" type="button" onClick={() => overviewFrame.openFilesRoot({ kind: "project", path: p.path, label: p.name })}>
              <div class="row">
                <strong class="session-title">{p.name}</strong>
                {n > 0 && (
                  <span class="pill ok">
                    {n} {t("common.session_cap")}
                    {n === 1 ? "" : "s"}
                  </span>
                )}
              </div>
              <div class="session-where dim">
                {p.path}
                {p.branch ? ` · ${p.branch}` : ""}
              </div>
              {/* EPIC-P123 T123.7: die Hintergrundläufe des Projekts — ohne Zustandspunkt sagt die Zeile selbst „arbeitet“. */}
              <SideMarks side={mergeSide(own.map((s) => s.sideStatus))} sayWorking showEnded={false} />
              {/* EPIC-P123 T123.5: Zähler je Gruppe, darunter die blockierten Sessions; „bereit“ und „unbekannt“ zählen nicht. */}
              {countText !== "" && (
                <div class="project-stand" data-testid="project-stand">
                  {countText}
                </div>
              )}
              {titles.length > 0 && (
                <div class="project-blocked dim">
                  {tOverview("overview.project_blocked_title")}: {blockedText}
                </div>
              )}
              <div class="session-activity">
                <span class="session-activity-text dim">{t("common.open_file_tree")}</span>
              </div>
            </button>
            {/* EPIC-P132: wie die Skill-Vorschläge nur auf Karten mit Sitzungen — sonst liest die Übersicht jedes Projekt. */}
            {n > 0 && overviewFrame.renderProjectMemory({ path: p.path })}
            {n > 0 && overviewFrame.renderSkillSuggestions({ path: p.path })}
          </Card>
        );
      })}
    </section>
  );
}
