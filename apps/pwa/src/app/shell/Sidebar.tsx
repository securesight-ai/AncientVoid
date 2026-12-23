import { t } from "../../shared/i18n/index.ts";
import type { ListPage } from "../route.ts";
import { TabIcon } from "../TabIcon.tsx";
import { openCommandBar } from "../../features/commands/index.ts";
import { openLayer } from "../layers.ts";
import { saveSidebar, SIDEBAR_ENTRIES } from "./sidebar.ts";
import { AREAS } from "./areas.ts";
import { areaLabels, areaEntries, useSidebar } from "./AreaLinks.tsx";
import { AppRailGroup } from "./AppEntries.tsx";
import { tApp } from "../i18n.ts";

export function Sidebar({ active, onNavigate, onSessions, activeApp = null, onOpenApp }: { onSessions: () => void; active: ListPage | null; onNavigate: (page: ListPage) => void; activeApp?: string | null; onOpenApp: (appId: string) => void }) {
  const prefs = useSidebar();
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
      {AREAS.map((area) => area === "apps" ? (
        <AppRailGroup active={activeApp} onOpen={onOpenApp} />
      ) : (
        <div key={area} data-area={area} role="group" aria-label={areaLabels[area]}>
          {area === "sessions" && <button class="dock-item" type="button" aria-label={areaLabels.sessions} title={areaLabels.sessions} aria-haspopup="dialog" onClick={onSessions}><TabIcon name="chat" /></button>}
          {areaEntries(area, prefs).map((id) => {
            const entry = SIDEBAR_ENTRIES.find((e) => e.id === id)!;
            return <button key={id} type="button" class={`dock-item${active === entry.page ? " active" : ""}`} title={entry.label} aria-label={id === "new" ? t("common.new_session") : entry.label} data-shortcut={id === "search" ? "command.toggle" : id === "dashboard" ? "view.home" : undefined} data-sidebar-id={id} onClick={() => {
              if (entry.page) onNavigate(entry.page);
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
    <button type="button" class="dock-item" aria-label={tApp("shell.sidebar_configure")} title={tApp("shell.sidebar_configure")} onClick={() => onNavigate("settings")}><TabIcon name="regler" /></button>
  </nav>;
}
