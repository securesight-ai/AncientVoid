import { useEffect, useState } from "preact/hooks";
import { t, tApp } from "../i18n.ts";
import { pageHash, type ListPage } from "../route.ts";
import { AREAS, pagesOf, type Area } from "./areas.ts";
import { TabIcon } from "../TabIcon.tsx";
import { SIDEBAR_ENTRIES, loadSidebar, SIDEBAR_KEY, subscribeSidebar, type SidebarPreferences } from "./sidebar.ts";

export function useSidebar() {
  const [prefs, setPrefs] = useState(loadSidebar);
  useEffect(() => {
    const sync = () => setPrefs(loadSidebar());
    const storage = (e: StorageEvent) => { if (e.key === SIDEBAR_KEY || e.key === null) sync(); };
    const off = subscribeSidebar(sync);
    window.addEventListener("storage", storage);
    return () => { off(); window.removeEventListener("storage", storage); };
  }, []);
  return prefs;
}

export const areaLabels: Record<Area, string> = {
  start: tApp("dock.start"),
  sessions: tApp("shell.area_sessions"),
  agents: tApp("shell.area_agents"),
  apps: tApp("shell.area_apps"),
  knowledge: tApp("shell.area_knowledge"),
  system: tApp("shell.area_system"),
  account: tApp("shell.area_account"),
};

export const pageLabels = {
  dashboard: tApp("dock.start"), settings: tApp("dock.settings"),
  swarms: t("app.swarms"), fabric: tApp("dock.fabric"), automationen: tApp("dock.automations"),
  vault: tApp("dock.vault"), media: tApp("dock.media"), analyse: tApp("dock.analyse"), mockups: t("mockups.title"),
  statistics: t("dock.statistics"), terminal: tApp("dock.terminal"), pentest: tApp("dock.pentest"),
  releasenotes: tApp("dock.releasenotes"), status: tApp("dock.providerStatus"), pc: tApp("shell.area_pc"),
  netz: "Netz",
};

export function areaEntries(area: Area, prefs: SidebarPreferences): string[] {
  const ids = new Set<string>(pagesOf(area));
  if (area === "sessions") ids.add("search").add("projects").add("new");
  return prefs.order.filter((id) => ids.has(id) && !prefs.hidden.includes(id));
}

export function AreaLinks({ page }: { page: ListPage }) {
  const prefs = useSidebar();
  const area = AREAS.find((a) => pagesOf(a).some((p) => p === page));
  if (!area) return null;
  const pages = pagesOf(area).filter((p) => p === page || !prefs.hidden.includes(p));
  if (pages.length < 2) return null;
  return <nav class="area-links" aria-label={areaLabels[area]}>
    {pages.map((p) => <a key={p} href={pageHash(p)} aria-current={page === p ? "page" : undefined}><TabIcon name={SIDEBAR_ENTRIES.find((entry) => entry.page === p)!.icon} />{pageLabels[p]}</a>)}
  </nav>;
}
