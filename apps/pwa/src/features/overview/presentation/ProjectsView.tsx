import { t } from "../../../shared/i18n/index.ts";
import { Card, EmptyState } from "../../../shared/ui/index.ts";
import type { OverviewProject, OverviewSession } from "../application/ports.ts";
import { useOverviewFrame } from "../application/frame-context.ts";
import { mergeSide } from "../domain/side-runs.ts";
import { SideMarks } from "./SideMarks.tsx";

export function ProjectsView({
  projects,
  warning,
  sessions,
}: {
  projects: OverviewProject[] | null;
  warning: string;
  sessions: OverviewSession[];
}) {
  const overviewFrame = useOverviewFrame();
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
      {projects.map((p) => {
        const own = sessions.filter((s) => s.archived !== true && s.project === p.path);
        const n = own.length;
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
              <div class="session-activity">
                <span class="session-activity-text dim">{t("common.open_file_tree")}</span>
              </div>
            </button>
            {n > 0 && overviewFrame.renderSkillSuggestions({ path: p.path })}
          </Card>
        );
      })}
    </section>
  );
}
