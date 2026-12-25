import { AppIcon } from "../../features/apps/index.ts";
import { useMenuApps } from "../../features/apps/application/use-apps.ts";
import { areaLabels } from "./AreaLinks.tsx";

type AppEntriesProps = { active: string | null; onOpen: (appId: string) => void };

/**
 * EPIC-P115: die sichtbaren Apps als Menüeinträge, in der Reihenfolge der Geräteliste. Sie liegen nicht
 * im Katalog (`SIDEBAR_ENTRIES`). Ohne sichtbare Apps gibt es die Gruppe nicht.
 */
export function AppRailGroup({ active, onOpen }: AppEntriesProps) {
  const apps = useMenuApps();
  if (apps.length === 0) return null;
  return (
    <div data-area="apps" role="group" aria-label={areaLabels.apps}>
      {apps.map((entry) => (
        <button key={entry.id} type="button" class={`dock-item${active === entry.id ? " active" : ""}`} title={entry.name} aria-label={entry.name} data-app-id={entry.id} onClick={() => onOpen(entry.id)}>
          <AppIcon desktopId={entry.kind === "desktop" ? entry.desktopId : null} icon={entry.icon} /><span class="lb">{entry.name}</span>
        </button>
      ))}
    </div>
  );
}

/** Dieselben Einträge als Abschnitt im Blatt „Mehr“ am Handy. */
export function AppSheetSection({ active, onOpen }: AppEntriesProps) {
  const apps = useMenuApps();
  if (apps.length === 0) return null;
  return (
    <section class="more-area">
      <h3>{areaLabels.apps}</h3>
      {apps.map((entry) => (
        <button key={entry.id} type="button" class={`more-item${active === entry.id ? " active" : ""}`} title={entry.name} data-app-id={entry.id} onClick={() => onOpen(entry.id)}>
          <AppIcon desktopId={entry.kind === "desktop" ? entry.desktopId : null} icon={entry.icon} />
          <span>{entry.name}</span>
        </button>
      ))}
    </section>
  );
}
