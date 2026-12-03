import { t } from "../../../shared/i18n/index.ts";
import { Card, EmptyState } from "../../../shared/ui/index.ts";
import type { DiscoveredProject, SessionRecord } from "../../../shared/api.ts";
import { openFilesRoot } from "../frame.ts";

export function ProjectsView({ projects, warning, sessions }: { projects: DiscoveredProject[] | null; warning: string; sessions: SessionRecord[] }) {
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
        const n = sessions.filter((s) => s.archived !== true && s.project === p.path).length;
        return (
          <Card key={p.path} class="project-card">
            <button
              class="session-open"
              type="button"
              onClick={() => openFilesRoot({ kind: "project", path: p.path, label: p.name })}
            >
              <div class="row">
                <strong class="session-title">{p.name}</strong>
                {n > 0 && <span class="pill ok">{n} {t("common.session_cap")}{n === 1 ? "" : "s"}</span>}
              </div>
              <div class="session-where dim">
                {p.path}
                {p.branch ? ` · ${p.branch}` : ""}
              </div>
              <div class="session-activity">
                <span class="session-activity-text dim">{t("common.open_file_tree")}</span>
              </div>
            </button>
          </Card>
        );
      })}
    </section>
  );
}

/** EPIC-P47 T47.3: Karte je Fleet-Host; Klick filtert die Session-Ansicht auf den Host. */
