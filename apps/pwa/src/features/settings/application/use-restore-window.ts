import { useSettingsFrame } from "./frame-context.ts";
import type { SettingsWindowTarget } from "./ports.ts";

/** Ein gespeichertes Fenster wieder öffnen; das Ergebnis geht als Meldungstext an `report`. */
export function useRestoreWindow(report: (text: string) => void) {
  const win = useSettingsFrame().window;
  return (target: SettingsWindowTarget, geometry?: { left: number; top: number; width: number; height: number }) =>
    void win.openPopout(target, undefined, geometry).then((result) => report(result === "blocked" ? "Fenster blockiert — bitte Pop-ups für diese Seite erlauben." : "Fenster wiederhergestellt."));
}
