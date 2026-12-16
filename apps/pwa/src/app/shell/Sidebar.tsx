import { t } from "../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import type { ListPage } from "../route.ts";
import { TabIcon } from "../TabIcon.tsx";
import { openCommandBar } from "../../features/commands/index.ts";
import { openLayer } from "../layers.ts";
import { saveSidebar, SIDEBAR_ENTRIES } from "./sidebar.ts";
import { DEPTH3D_KEY, depth3dAllowed, subscribeDepth3d, toggleDepth3d } from "../depth3d.ts";
import { AREAS } from "./areas.ts";
import { areaLabels, areaEntries, useSidebar } from "./AreaLinks.tsx";
import { tApp } from "../i18n.ts";

export function Sidebar({ active, onNavigate, onSessions }: { onSessions: () => void; active: ListPage | null; onNavigate: (page: ListPage) => void }) {
  const prefs = useSidebar();
  // EPIC-P86 T86.2: der 3D-Eintrag zeigt den effektiven Zustand (Kaskade:
  // reduced-motion/Bewegung schlagen 3D). Attribut-Wandel am Wurzelelement
  // (auch von anderen Flächen/Tabs) synchronisiert ihn (MutationObserver
  // wie GraphPane).
  const [depth3d, setDepth3d] = useState(depth3dAllowed);
  useEffect(() => {
    const sync = () => setDepth3d(depth3dAllowed());
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-ctx-3d", "data-ctx-motion"] });
    const storage = (e: StorageEvent) => { if (e.key === DEPTH3D_KEY || e.key === null) sync(); };
    const off = subscribeDepth3d(() => sync());
    window.addEventListener("storage", storage);
    return () => { obs.disconnect(); off(); window.removeEventListener("storage", storage); };
  }, []);
  return <nav class={`dock sidebar${prefs.minimized ? " minimized" : ""}`} aria-label={t("shell.sidebar")} onKeyDown={(e) => {
    if (!["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].includes(e.key)) return;
    const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>(".dock-item")].filter((button) => button.offsetParent !== null);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    e.preventDefault();
    buttons[(at + (e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : buttons.length - 1)) % buttons.length]?.focus();
  }}>
    <button type="button" class="dock-item" aria-label={prefs.minimized ? tApp("shell.sidebar_expand") : tApp("shell.sidebar_minimize")} aria-expanded={!prefs.minimized} onClick={() => saveSidebar({ ...prefs, minimized: !prefs.minimized })}>☰</button>
    <div class="sidebar-entries" hidden={prefs.minimized}>
      {AREAS.map((area) => (
        <div key={area} data-area={area} role="group" aria-label={areaLabels[area]}>
          {area === "sessions" && <button class="dock-item" type="button" aria-label={areaLabels.sessions} title={areaLabels.sessions} aria-haspopup="dialog" onClick={onSessions}><TabIcon name="chat" /></button>}
          {areaEntries(area, prefs).map((id) => {
            const entry = SIDEBAR_ENTRIES.find((e) => e.id === id)!;
            // EPIC-P86 T86.2: Aktions-Einträge togglen statt zu navigieren.
            const is3d = entry.action === "toggle-depth3d";
            const active3d = is3d && depth3d;
            return <button key={id} type="button" class={`dock-item${active3d || (!is3d && active === entry.page) ? " active" : ""}`} title={entry.label} aria-label={id === "new" ? t("common.new_session") : entry.label} {...(is3d ? { "aria-pressed": depth3d } : {})} data-sidebar-id={id} onClick={() => {
              if (is3d) toggleDepth3d();
              else if (entry.page) onNavigate(entry.page);
              else if (id === "search") openCommandBar();
              else openLayer("files");
            }}>
              <TabIcon name={entry.icon} /><span class="lb">{entry.label}</span>
            </button>;
          })}
        </div>
      ))}
    </div>
    <div data-area="account" role="group" aria-label={areaLabels.account} hidden={prefs.minimized}>
      {!prefs.hidden.includes("settings") && (
        <button type="button" class={`dock-item${active === "settings" ? " active" : ""}`} title={tApp("dock.settings")} aria-label={tApp("dock.settings")} data-sidebar-id="settings" onClick={() => onNavigate("settings")}>
          <TabIcon name="einstellungen" />
        </button>
      )}
    </div>
    {/* Recovery stays outside the configurable entries, even if every entry is hidden. */}
    <button type="button" class="dock-item" aria-label={tApp("shell.sidebar_configure")} title={tApp("shell.sidebar_configure")} onClick={() => onNavigate("settings")}><TabIcon name="einstellungen" /></button>
  </nav>;
}
