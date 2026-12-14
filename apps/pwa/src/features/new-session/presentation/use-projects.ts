import { useEffect, useState } from "preact/hooks";
import { createProjectOnHost } from "../application/start.ts";
import type { NewSessionClient, NewSessionProject } from "../application/ports.ts";

/** Projekte des gewählten Hosts, Vorauswahl und Neuanlage. */
export function useProjects(api: NewSessionClient, lastProject: string | undefined, setError: (error: string) => void) {
  const [project, setProject] = useState("");
  const [projects, setProjects] = useState<NewSessionProject[] | null>(null);
  // BUG-0173: ob Projekt-Wurzeln konfiguriert sind, ist eine eigene Tatsache —
  // die Anzahl der gefundenen Repos darf nicht als Stellvertreter herhalten.
  const [rootsInfo, setRootsInfo] = useState<{ configured: boolean; roots: string[] } | null>(null);
  // BUG-0009/0169: grindige Wurzeln und gekürzte Listen dürfen nicht verschwinden.
  const [projectWarnings, setProjectWarnings] = useState<string[]>([]);
  // T-PJ1: inline project creation (git init in first projectRoot)
  const [newProject, setNewProject] = useState("");
  const [creating, setCreating] = useState(false);
  const createNewProject = async () => {
    const name = newProject.trim();
    if (!name || creating) return;
    setCreating(true);
    setError("");
    try {
      // BUG-0311: über den host-gebundenen API-Stub (`api`), nicht hubApi —
      // sonst git-init't der heimische Hub und der Pfad stammt vom falschen Host.
      const made = await createProjectOnHost(api, name);
      if (made) {
        setNewProject("");
        setProjects(made.projects);
        setProject(made.project);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreating(false);
    }
  };
  useEffect(() => {
    let alive = true;
    setProjects(null);
    setProject("");
    api
      .projects()
      .then((res) => {
        if (!alive) return;
        setProjects(res.projects);
        setRootsInfo({ configured: res.rootsConfigured ?? res.projects.length > 0, roots: res.roots ?? [] });
        setProjectWarnings(res.warnings ?? []);
        // Preselect the first discovered project so "Starten" works
        // without any typing when a picker is shown. BUG-0173: der gemerkte
        // Pfad gilt auch dann, wenn gar kein Git-Repo gefunden wurde — sonst
        // tippen Nutzer, die ohne Git arbeiten, jeden Tag alles neu.
        setProject((p) => p || lastProject || res.projects[0]?.path || "");
      })
      .catch(() => {
        // T1.5-5: an unreachable /api/projects must not make the form
        // unusable — fall back to the free-text path exactly as if no
        // projectRoots were configured (BUG-0006 lesson: onboarding paths
        // must never become a dead end).
        if (alive) setProjects([]);
        if (alive) setRootsInfo(null);
      });
    return () => {
      alive = false;
    };
  }, [api]);

  return { project, setProject, projects, rootsInfo, projectWarnings, newProject, setNewProject, creating, createNewProject };
}
