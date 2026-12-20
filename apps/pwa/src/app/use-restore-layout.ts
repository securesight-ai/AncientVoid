import { useEffect } from "preact/hooks";
import { useSettingsFrame } from "../features/settings/application/frame-context.ts";
import type { WorkspaceLive } from "./use-workspace.ts";

/** Layout-Vorgabe aus den Einstellungen (gespeicherte Presets) wird Arbeitsplatz:
 * Layout-Art und Kachel-Anteile übernehmen, Fokus auf die erste Kachel. */
export function useRestoreLayout(latest: WorkspaceLive) {
  const settingsFrame = useSettingsFrame();
  useEffect(() => settingsFrame.layoutRestore.subscribe((layout) => {
    const current = latest.current.ws;
    latest.current.changeWorkspace({ ...current, layout: layout.kind, focus: 0, sizes: { col: layout.col, row: layout.row, col2: layout.col2 } });
  }), []);
}
