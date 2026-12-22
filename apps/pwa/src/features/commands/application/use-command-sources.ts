import { useEffect, useState } from "preact/hooks";
import { useCommandsFrame } from "./frame-context.ts";
import type { QuickSources } from "./quick.ts";

/** Sessions und Projekte für die Schnellsprünge — geladen, solange die Leiste offen und aktiv ist. */
export function useCommandSources(open: boolean, active: boolean): Omit<QuickSources, "here"> {
  const { api } = useCommandsFrame();
  const [sources, setSources] = useState<Omit<QuickSources, "here">>({ sessions: [], projects: [] });
  useEffect(() => {
    if (!open || !active) return;
    let alive = true;
    void api
      .fleetSessions()
      .catch(() => api.sessions())
      .then((sessions) => alive && setSources((s) => ({ ...s, sessions })))
      .catch(() => undefined);
    void api
      .projects()
      .then((r) => alive && setSources((s) => ({ ...s, projects: r.projects })))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [open, active, api]);
  return sources;
}
