import { useEffect, useState } from "preact/hooks";
import type { NewSessionClient, WorkspacePreview } from "./ports.ts";
import { tNewSession } from "../i18n.ts";

/** EPIC-P38 T38.4: Vorschau des Arbeitsorts (Git, Dirty, Belegung) für das gewählte Projekt.
 * Ohne Git setzt `onNoWorktree` den Modus auf „direkt“, statt scheitern zu lassen. */
export function useWorkspacePreview(hub: Pick<NewSessionClient, "workspacePreview">, project: string, onNoWorktree: () => void) {
  const [preview, setPreview] = useState<WorkspacePreview | null>(null);
  const [failure, setFailure] = useState("");

  useEffect(() => {
    setPreview(null);
    setFailure("");
    if (!project) return;
    let alive = true;
    hub
      .workspacePreview(project)
      .then((p) => {
        if (!alive) return;
        setPreview(p);
        if (!p.worktreePossible) onNoWorktree();
      })
      .catch((err) => alive && setFailure(err instanceof Error ? err.message : tNewSession("newsession.preview_unavailable")));
    return () => {
      alive = false;
    };
  }, [project, hub]);

  return { preview, failure };
}
