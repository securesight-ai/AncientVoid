import { t } from "../../shared/i18n/index.ts";
import type { ListPage } from "../route.ts";
import { TabIcon } from "../TabIcon.tsx";
import { openCommandBar } from "../../features/commands/index.ts";
import { openLayer } from "../layers.ts";
import { inSidebar, isSystemPage, lastSystemPage, saveSidebar, SIDEBAR_ENTRIES } from "./sidebar.ts";
import { areaLabels, useSidebar } from "./AreaLinks.tsx";
import { AppRailGroup } from "./AppEntries.tsx";
import { tApp } from "../i18n.ts";
import { ChatEntryIcon } from "../ChatEntryIcon.tsx";
import { chatOpensWindow } from "../windows/chat-window.ts";

/** Kürzel hinter den Zielen, auch für die Leiste am Handy (Dock.tsx). „approvals“ gibt es hier nicht als Eintrag. */
export const ENTRY_SHORTCUT: Record<string, string | undefined> = {
  search: "command.toggle", dashboard: "view.home", sessions: "sessions.open", new: "view.new", projects: "files.toggle", terminal: "view.terminal", vault: "view.vault",
};

export function Sidebar({ active, onNavigate, activeApp = null, onOpenApp, onOpenChatWindow }: { active: ListPage | null; onNavigate: (page: ListPage) => void; activeApp?: string | null; onOpenApp: (appId: string) => void; onOpenChatWindow?: (() => void) | undefined }) {
  const prefs = useSidebar();
  const chatLabel = tApp(chatOpensWindow() ? "shell.chat_window" : "app.chat_hint");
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
      {prefs.order.filter((id) => id !== "settings" && inSidebar(id) && !prefs.hidden.includes(id)).map((id) => {
        const entry = SIDEBAR_ENTRIES.find((e) => e.id === id)!;
        const current = id === "system" ? isSystemPage(active) : entry.page !== undefined && active === entry.page;
        return <button key={id} type="button" class={`dock-item${current ? " active" : ""}`} aria-current={current ? "page" : undefined} title={entry.label} aria-label={entry.label} aria-haspopup={id === "sessions" ? "dialog" : undefined} data-shortcut={ENTRY_SHORTCUT[id]} data-sidebar-id={id} onClick={() => {
          if (entry.page) onNavigate(entry.page);
          else if (id === "system") onNavigate(lastSystemPage());
          else if (id === "search") openCommandBar();
          else openLayer(id === "sessions" ? "sessions" : "files");
        }}>
          <TabIcon name={entry.icon} /><span class="lb">{entry.label}</span>
        </button>;
      })}
      <AppRailGroup active={activeApp} onOpen={onOpenApp} />
    </div>
    <div data-area="account" role="group" aria-label={areaLabels.account} hidden={prefs.minimized}>
      {onOpenChatWindow && (
        <button type="button" class="dock-item chat-window-open" title={chatLabel} aria-label={chatLabel} onClick={onOpenChatWindow}><ChatEntryIcon /></button>
      )}
      <button type="button" class="dock-item desk-open" data-shortcut="desk.open" title={tApp("windows.desk_new")} aria-label={tApp("windows.desk_new")} onClick={() => openLayer("desk")}><TabIcon name="schirm" /></button>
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
