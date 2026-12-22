import { t } from "../../../shared/i18n/index.ts";
import type { NewSessionHost } from "../application/ports.ts";
import type { useProjects } from "../application/use-projects.ts";
import { groupProjects, projectLabel } from "../application/project-groups.ts";
import type { NewSessionProject } from "../application/ports.ts";
import { tNewSession } from "../i18n.ts";

interface Props {
  hosts: NewSessionHost[];
  host: string | null;
  setHost: (host: string) => void;
  projects: ReturnType<typeof useProjects>;
}

/** BUG-0244: linke Spalte — Host, Projekt, neues Projekt, Pfad. */
export function ProjectColumn({ hosts, host, setHost, projects: state }: Props) {
  const { projects, project, setProject, rootsInfo, projectWarnings, newProject, setNewProject, creating, createNewProject } = state;
  return (
    <>
      {/* BUG-0311: Der Host führt das Formular an — Pfad, wählbares Repo,
          Adapter und Skills hängen alle von ihm ab; erst danach folgen
          Projekt und Pfad. */}
      {hosts.length > 1 && (
        <label>
          {t("common.host")}
          <select value={host ?? ""} onChange={(e) => setHost((e.target as HTMLSelectElement).value)}>
            {hosts.map((h) => (
              <option key={h.hostId} value={h.hostId} disabled={h.state !== "reachable"}>
                {h.hostId}
                {h.self ? tNewSession("newsession.this_suffix") : h.state !== "reachable" ? ` (${h.state})` : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {t("newsession.project")}
        {projects === null ? (
          <input disabled placeholder={t("common.loading_short")} />
        ) : projects.length > 0 ? (
          <select
            value={projects.some((p) => p.path === project) ? project : ""}
            onChange={(e) => setProject((e.target as HTMLSelectElement).value)}
          >
            {projects.every((p) => p.path !== project) && <option value="">{tNewSession("newsession.own_path_below")}</option>}
            {groupProjects(projects).map((group) => {
              // Jeder Eintrag braucht eine Option, deren Text allein trägt: mobile Browser zeigen
              // das optgroup-Label nicht überall (Review zu #1298).
              const title = (p: NewSessionProject, main?: NewSessionProject) => `${main ? `${main.name} · ` : ""}${projectLabel(p)}`;
              const suffix = tNewSession("newsession.worktree_suffix");
              if (group.worktrees.length === 0) {
                return (
                  <option key={group.main.path} value={group.main.path}>
                    {title(group.main)}
                    {group.worktree ? suffix : ""}
                  </option>
                );
              }
              return (
                // Natives optgroup: auf dem Handy nicht anwählbare Gruppenüberschrift über den Optionen.
                <optgroup key={group.main.path} label={projectLabel(group.main)}>
                  <option value={group.main.path}>{title(group.main)}</option>
                  {group.worktrees.map((p) => (
                    <option key={p.path} value={p.path}>
                      {title(p, group.main)}
                      {suffix}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        ) : rootsInfo?.configured ? (
          <span class="dim" style="font-size: calc(11px * var(--font-scale, 1))">
            {tNewSession("newsession.no_git_repo_in_roots")}{rootsInfo.roots.join(", ")}{tNewSession("newsession.type_path_note")}
          </span>
        ) : (
          <span class="dim" style="font-size: calc(11px * var(--font-scale, 1))">
            {tNewSession("newsession.no_project_roots")}
          </span>
        )}
      </label>
      {projectWarnings.length > 0 && (
        <ul class="dim form-warnings">
          {projectWarnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}
      {projects !== null && (rootsInfo?.configured ?? projects.length > 0) && (
        <div class="form-inline-row">
          <input
            class="form-inline-grow"
            value={newProject}
            onInput={(e) => setNewProject((e.target as HTMLInputElement).value)}
            placeholder={tNewSession("newsession.new_project_name")}
          />
          <button type="button" disabled={!newProject.trim() || creating} onClick={createNewProject}>
            {creating ? "…" : tNewSession("newsession.add_create")}
          </button>
        </div>
      )}
      <label>
        {tNewSession("newsession.path")}
        <input
          value={project}
          onInput={(e) => setProject((e.target as HTMLInputElement).value)}
          placeholder={tNewSession("new-session.user_repo")}
          autocapitalize="off"
          autocorrect="off"
          spellcheck={false}
        />
      </label>
    </>
  );
}
