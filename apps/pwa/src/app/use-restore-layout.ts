import { useEffect } from "preact/hooks";
import { subscribeRestoreLayout } from "../features/settings/application/layout-restore.ts";
import type { WorkspaceLive } from "./use-workspace.ts";

/** Layout-Vorgabe aus den Einstellungen (gespeicherte Presets) wird Arbeitsplatz:
 * Layout-Art und Kachel-Anteile übernehmen, Fokus auf die erste Kachel. */
export function useRestoreLayout(latest: WorkspaceLive) {
  useEffect(() => subscribeRestoreLayout((layout) => {
    const current = latest.current.ws;
    latest.current.changeWorkspace({ ...current, layout: layout.kind, focus: 0, sizes: { col: layout.col, row: layout.row, col2: layout.col2 } });
  }), []);
}
