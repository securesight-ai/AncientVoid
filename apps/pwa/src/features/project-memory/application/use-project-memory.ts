import { useEffect, useState } from "preact/hooks";
import type { ProjectMemoryView } from "@ancientvoid/contracts";
import { lineFacts, type LineFacts } from "../domain/line.ts";
import { useProjectMemoryFrame } from "./frame-context.ts";

/**
 * EPIC-P132: Stand des Projektgedächtnisses für eine Projektkarte. Fällt der Hub aus, bleibt der zuletzt gelesene Stand mit
 * seiner Lesezeit stehen (K10); ohne einen solchen gibt es keine Zeile.
 */
export function useProjectMemory(project: string) {
  const { api, store } = useProjectMemoryFrame();
  const [view, setView] = useState<ProjectMemoryView | null>(null);
  const [failed, setFailed] = useState(false);
  const [seen, setSeen] = useState(() => store.seen(project));
  const [off, setOffState] = useState(() => store.off());

  useEffect(() => {
    let alive = true;
    void api
      .read(project)
      .then((next) => {
        if (!alive) return;
        setView(next);
        setFailed(false);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [project]);

  /** Beim Öffnen der Seite: was jetzt da ist, gilt als gesehen. */
  const markSeen = (): void => {
    const at = view?.newestAt ?? view?.readAt;
    if (!at) return;
    store.markSeen(project, at);
    setSeen(at);
  };
  const setOff = (next: boolean): void => {
    store.setOff(next);
    setOffState(next);
  };
  const facts: LineFacts | null = view ? lineFacts(view, seen, off) : null;
  return { view, failed, facts, off, markSeen, setOff };
}
