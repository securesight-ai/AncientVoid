import { useState } from "preact/hooks";
import type { DiffHunk } from "../domain/diff-dto.ts";
import { useSessionApi } from "./use-session-api.ts";

/**
 * Einen eingeklappten Diff-Block ganz laden (AC-P2-1: mit `commit` gegen `sha^..sha`, sonst gegen das
 * Arbeitsverzeichnis). Ein Fehlschlag oder ein fehlender Block ändert nichts — der Block bleibt zu, kein Absturz.
 */
export function useHunkExpand(sessionId: string, path: string, commit: string | undefined, index: number) {
  const api = useSessionApi();
  const [expanded, setExpanded] = useState<DiffHunk | null>(null);
  const [loading, setLoading] = useState(false);
  const expand = async (): Promise<void> => {
    setLoading(true);
    try {
      const full = (await api.sessionDiffHunk(sessionId, path, commit)).hunks[index];
      if (full) setExpanded(full);
    } catch {
      // stays collapsed — a failed expand is a no-op, not a crash
    } finally {
      setLoading(false);
    }
  };
  return { expanded, loading, expand };
}
