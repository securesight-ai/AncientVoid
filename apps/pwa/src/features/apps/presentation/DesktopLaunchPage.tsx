import type { DesktopAppStart } from "@ancientvoid/contracts";
import { useApps, useDesktopLaunch } from "../application/use-apps.ts";
import type { DesktopAppEntry } from "../domain/types.ts";
import { tApps } from "../i18n.ts";
import { Button } from "../../../shared/ui/index.ts";

function launchText(name: string, launch: DesktopAppStart | "running"): string {
  // Erfolgreich geöffnet und noch beim Öffnen sagen dasselbe: Der Hub meldet den Start, nicht das Fenster.
  if (launch === "running" || launch.ok) return tApps("apps.desktop_starting", { name });
  if (launch.reason === "not-found") return tApps("apps.desktop_missing", { name });
  if (launch.reason === "unavailable") return tApps("apps.desktop_unavailable");
  return launch.detail === null ? tApps("apps.desktop_failed_plain", { name }) : tApps("apps.desktop_failed", { name, detail: launch.detail });
}

/**
 * EPIC-P125 (AC-P125-6): die Seite eines Starter-Eintrags. Der Tipp, der sie öffnet, startet die App am
 * Rechner des Hubs — einmal je Besuch — und hier steht, wie es ausging. Fehlt der Eintrag im Starter,
 * geht er mit einem Tipp aus der Liste.
 */
export function DesktopLaunchPage({ entry }: { entry: DesktopAppEntry }) {
  const { state, save } = useApps();
  const { launch, again } = useDesktopLaunch(entry.desktopId);
  const failed = launch !== "running" && !launch.ok ? launch : null;
  return (
    <div class="app-view" data-testid="app-page" data-app-id={entry.id}>
      <p class="dim">{tApps("apps.desktop_hint")}</p>
      <p class="push-status" role="status" data-testid="app-launch-status">{launchText(entry.name, launch)}</p>
      {failed && failed.reason !== "not-found" && <Button variant="primary" onClick={again}>{tApps("apps.desktop_again")}</Button>}
      {failed?.reason === "not-found" && state.status === "ok" && (
        <Button variant="danger" onClick={() => save(state.entries.filter((candidate) => candidate.id !== entry.id))}>{tApps("apps.desktop_remove")}</Button>
      )}
    </div>
  );
}
