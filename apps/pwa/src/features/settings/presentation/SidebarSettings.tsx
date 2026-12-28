import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import { SettingRow, SettingsSection, Switch } from "./parts.tsx";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "../application/frame-context.ts";


export function SidebarSettings() {
  const settingsFrame = useSettingsFrame();
  const { ui } = settingsFrame;
  const [prefs, setPrefs] = useState(settingsFrame.window.loadSidebar);
  const [edgeHide, setEdgeHide] = useState(ui.edgeHideOn);
  useEffect(() => ui.subscribeEdgeHide(() => setEdgeHide(ui.edgeHideOn())), []);
  useEffect(() => {
    const sync = () => setPrefs(settingsFrame.window.loadSidebar());
    const key = settingsFrame.window.SIDEBAR_KEY;
    const storage = (e: StorageEvent) => {
      if (e.key === key || e.key === null) sync();
    };
    const off = settingsFrame.window.subscribeSidebar(sync);
    window.addEventListener("storage", storage);
    return () => {
      off();
      window.removeEventListener("storage", storage);
    };
  }, []);
  const entries = settingsFrame.window.SIDEBAR_ENTRIES;
  // Nur, was in der Leiste einzeln steht; die System-Seiten liegen unter „System“ und behalten ihren Platz in `order`.
  const shown = prefs.order.filter((id) => entries.some((e) => e.id === id));
  const move = (index: number, by: number) => {
    const next = [...shown];
    [next[index], next[index + by]] = [next[index + by]!, next[index]!];
    let at = 0;
    const order = prefs.order.map((id) => (shown.includes(id) ? next[at++]! : id));
    settingsFrame.window.saveSidebar({ ...prefs, order });
  };
  return (
    <SettingsSection title={t("shell.sidebar")} testid="sidebar-settings">
      <SettingRow label={tSettings("settings.edge_hide")} hint={tSettings("settings.edge_hide_hint")}>
        <Switch label={tSettings("settings.edge_hide")} checked={edgeHide} onChange={ui.applyEdgeHide} />
      </SettingRow>
      <p class="dim">{tSettings("settings.sidebar_order")}</p>
      {shown.map((id, i) => {
        const entry = entries.find((e) => e.id === id)!;
        return (
          <SettingRow key={id} label={entry.label}>
            <Button aria-label={`${entry.label} nach oben`} title={`${entry.label} nach oben`} disabled={i === 0} onClick={() => move(i, -1)}>
              ↑
            </Button>
            <Button
              aria-label={`${entry.label} nach unten`}
              title={`${entry.label} nach unten`}
              disabled={i === shown.length - 1}
              onClick={() => move(i, 1)}
            >
              ↓
            </Button>
            <Switch
              label={`${entry.label} anzeigen`}
              checked={!prefs.hidden.includes(id)}
              onChange={(show) =>
                settingsFrame.window.saveSidebar({
                  ...prefs,
                  hidden: show ? prefs.hidden.filter((x) => x !== id) : [...prefs.hidden, id],
                })
              }
            />
          </SettingRow>
        );
      })}
      <Button onClick={() => settingsFrame.window.saveSidebar(settingsFrame.window.defaultSidebar(prefs.minimized))}>
        {tSettings("settings.reset_sidebar")}
      </Button>
    </SettingsSection>
  );
}
