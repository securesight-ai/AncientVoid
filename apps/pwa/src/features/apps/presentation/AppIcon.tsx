import { useAppsFrame } from "../application/frame-context.ts";
import { useLauncherIcon } from "../application/use-apps.ts";

/**
 * EPIC-P125 T125.5: Das Symbol eines Eintrags — aus dem Starter, wo er herkommt, sonst das der Liste.
 * Menü, Einstellungen und Übernahme-Dialog zeigen dasselbe.
 */
export function AppIcon({ desktopId, icon }: { desktopId: string | null; icon: string }) {
  const { RenderIcon } = useAppsFrame();
  const url = useLauncherIcon(desktopId);
  return url === null ? <RenderIcon id={icon} /> : <img class="tab-icon launcher-icon" src={url} alt="" width="22" height="22" decoding="async" />;
}
