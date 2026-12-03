import { t } from "../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import { loadSidebar, saveSidebar, sidebarEntries, sidebarEvent, sidebarKey } from "./frame.ts";
import { Button } from "../../shared/ui/index.ts";
import { SettingRow, SettingsSection, Switch } from "./parts.tsx";

export function SidebarSettings() {
  const [prefs, setPrefs] = useState(loadSidebar);
  useEffect(() => {
    const sync = () => setPrefs(loadSidebar());
    const key = sidebarKey();
    const event = sidebarEvent();
    const storage = (e: StorageEvent) => {
      if (e.key === key || e.key === null) sync();
    };
    window.addEventListener(event, sync);
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener(event, sync);
      window.removeEventListener("storage", storage);
    };
  }, []);
  const entries = sidebarEntries();
  const move = (index: number, by: number) => {
    const order = [...prefs.order];
    [order[index], order[index + by]] = [order[index + by]!, order[index]!];
    saveSidebar({ ...prefs, order });
  };
  return (
    <SettingsSection title={t("shell.sidebar")} testid="sidebar-settings">
      <p class="dim">{t("settings.sidebar_order")}</p>
      {prefs.order.map((id, i) => {
        const entry = entries.find((e) => e.id === id)!;
        return (
          <SettingRow key={id} label={entry.label}>
            <Button aria-label={`${entry.label} nach oben`} title={`${entry.label} nach oben`} disabled={i === 0} onClick={() => move(i, -1)}>
              ↑
            </Button>
            <Button
              aria-label={`${entry.label} nach unten`}
              title={`${entry.label} nach unten`}
              disabled={i === prefs.order.length - 1}
              onClick={() => move(i, 1)}
            >
              ↓
            </Button>
            <Switch
              label={`${entry.label} anzeigen`}
              checked={!prefs.hidden.includes(id)}
              onChange={(show) =>
                saveSidebar({
                  ...prefs,
                  hidden: show ? prefs.hidden.filter((x) => x !== id) : [...prefs.hidden, id],
                })
              }
            />
          </SettingRow>
        );
      })}
      <Button onClick={() => saveSidebar({ order: entries.map((e) => e.id), hidden: [], minimized: false })}>
        {t("settings.reset_sidebar")}
      </Button>
    </SettingsSection>
  );
}
