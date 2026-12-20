import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import type { DevicePresetView as DevicePreset } from "../application/ports.ts";
import { SettingRow, SettingsSection } from "./parts.tsx";
import { Button } from "../../../shared/ui/index.ts";
import { deviceLocal } from "../../../shared/session/device.ts";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "../application/frame-context.ts";


const SAVED = "ancientvoid.named-presets.v1";
function savedPresets(parsePreset: (raw: string) => DevicePreset): Record<string, DevicePreset> {
  try {
    const raw: unknown = JSON.parse(deviceLocal.get(SAVED) ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).slice(0, 20).flatMap(([name, p]) => {
      try { return [[name, parsePreset(JSON.stringify(p))]]; } catch { return []; }
    }));
  } catch { return {}; }
}

/** Gerätelokal; exportiert nur freigegebene Darstellungs- und Geometriefelder. */
export function PresetSettings() {
  const settingsFrame = useSettingsFrame();
  const presets = settingsFrame.presets;
  const { defaultPreset, getPreset, parsePreset, setPreset, subscribePreset } = presets;
  const [p, update] = useState(getPreset);
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [saved, setSaved] = useState(() => savedPresets(parsePreset));
  const [json, setJson] = useState("");
  useEffect(() => {
    const sync = () => update(getPreset());
    const offs = [subscribePreset(sync), settingsFrame.appearance.subscribeAppearance(() => sync())];
    // Theme ohne features→app/theme-Import: data-theme am Wurzelelement.
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => { for (const off of offs) off(); mo.disconnect(); };
  }, []);
  const attempt = (action: () => void) => { try { action(); setMessage("Gespeichert — nur auf diesem Gerät."); } catch (e) { setMessage(e instanceof Error ? e.message : "Speichern fehlgeschlagen."); } };
  const change = (patch: Partial<DevicePreset>) => attempt(() => setPreset({ ...p, ...patch }));
  const store = (next: Record<string, DevicePreset>) => { deviceLocal.set(SAVED, JSON.stringify(next)); setSaved(next); };
  const capture = (): DevicePreset => {
    const ws = settingsFrame.window.parseWorkspace(deviceLocal.get("ancientvoid.workspace"));
    return { ...p, windows: Object.values(settingsFrame.window.getOpenWindows()).slice(0, 12).map(w => ({ target: w.target, geometry: settingsFrame.window.windowGeometry(w.target) })), layout: { ...p.layout, kind: ws.layout, ...settingsFrame.window.tileFractions(ws) } };
  };
  const restoreLayout = (next: DevicePreset) => {
    // Nur die Anordnung ändern: belegte Kacheln und ihre Verbindungen bleiben erhalten.
    settingsFrame.layoutRestore.request(next.layout);
  };
  return <SettingsSection title={tSettings("settings.appearance_layout_presets")}>
    <p class="settings-intro dim">{tSettings("settings.saved_on_device")}</p>
    <SettingRow label={tSettings("settings.density")}><select aria-label={tSettings("settings.density")} value={p.density} onChange={e => change({ density: e.currentTarget.value as DevicePreset["density"] })}><option value="comfortable">{tSettings("settings.comfortable")}</option><option value="compact">{tSettings("settings.compact")}</option></select></SettingRow>
    <SettingRow label={tSettings("settings.chat_width")}><select aria-label={tSettings("settings.chat_width")} value={p.chatWidth} onChange={e => change({ chatWidth: e.currentTarget.value as DevicePreset["chatWidth"] })}><option value="full">{tSettings("settings.full_width")}</option><option value="readable">{tSettings("settings.reading_width")}</option></select></SettingRow>
    <SettingRow label={tSettings("settings.code_size")}><input aria-label={tSettings("settings.code_size")} type="range" min="0.85" max="1.3" step="0.05" value={p.codeScale} onInput={e => change({ codeScale: Number(e.currentTarget.value) })} /><output>{Math.round(p.codeScale * 100)} %</output></SettingRow>
    <SettingRow label={tSettings("settings.corner_radius")}><input aria-label={tSettings("settings.corner_radius")} type="range" min="0" max="20" value={p.radius} onInput={e => change({ radius: Number(e.currentTarget.value) })} /></SettingRow>
    <SettingRow label={tSettings("settings.border_width")}><input aria-label={tSettings("settings.border_width")} type="range" min="1" max="3" value={p.border} onInput={e => change({ border: Number(e.currentTarget.value) })} /></SettingRow>
    <SettingRow label={tSettings("settings.surface_color")} hint="Wird nur bei lesbarem Textkontrast übernommen."><input type="color" aria-label={tSettings("settings.surface_color")} value={p.surface ?? (p.theme === "dark" ? "#121316" : "#ffffff")} onChange={e => change({ surface: e.currentTarget.value })} /><Button onClick={() => change({ surface: null })}>{tSettings("settings.default_surface")}</Button></SettingRow>
    <SettingRow label={tSettings("settings.local_background")} hint="PNG, JPEG oder WebP; maximal 500 KB."><input type="file" aria-label={tSettings("settings.local_background")} accept="image/png,image/jpeg,image/webp" onChange={e => {
      const file = e.currentTarget.files?.[0];
      if (!file) return;
      if (file.size > 500_000 || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) { setMessage("Nur PNG/JPEG/WebP bis 500 KB erlaubt."); return; }
      const reader = new FileReader();
      reader.onerror = () => setMessage("Bild konnte nicht gelesen werden.");
      reader.onload = () => change({ background: String(reader.result) });
      reader.readAsDataURL(file);
    }} /><Button onClick={() => change({ background: null })}>{tSettings("settings.remove_image")}</Button></SettingRow>
    <div class="preset-actions"><Button onClick={() => attempt(() => setPreset(defaultPreset()))}>{tSettings("settings.reset_appearance")}</Button>
      <Button onClick={() => { const next = { ...defaultPreset(), theme: "light" as const }; attempt(() => setPreset(next)); }}>{tSettings("settings.light")}</Button>
      <Button onClick={() => attempt(() => setPreset(defaultPreset()))}>{tSettings("settings.dark")}</Button>
    </div>
    <label>{tSettings("settings.preset_name")}<input aria-label={tSettings("settings.preset_name")} maxLength={60} value={name} onInput={e => setName(e.currentTarget.value)} /></label>
    <Button disabled={!name.trim() || (Object.keys(saved).length >= 20 && !Object.hasOwn(saved, name.trim()))} onClick={() => attempt(() => store({ ...saved, [name.trim()]: parsePreset(JSON.stringify(capture())) }))}>{tSettings("settings.save_appearance")}</Button>
    {Object.entries(saved).map(([title, preset]) => <div class="preset-actions" key={title}><span>{title}</span><Button aria-label={`Preset anwenden: ${title}`} onClick={() => attempt(() => { setPreset(preset); restoreLayout(preset); })}>{tSettings("settings.apply")}</Button><Button aria-label={`Preset löschen: ${title}`} onClick={() => attempt(() => store(Object.fromEntries(Object.entries(saved).filter(([k]) => k !== title))))}>{t("common.delete")}</Button></div>)}
    <p class="dim">{tSettings("settings.phone_preset")}</p>
    <Button onClick={() => change({ layout: { ...p.layout, window: { left: 0, top: 0, width: 390, height: 844 } } })}>{tSettings("settings.browser_preset_phone")}</Button>
    {(p.windows ?? []).map((w, i) => <Button key={i} onClick={() => { void settingsFrame.window.openPopout(w.target, undefined, w.geometry).then(result => setMessage(result === "blocked" ? "Fenster blockiert — bitte Pop-ups für diese Seite erlauben." : "Fenster wiederhergestellt.")); }}>{t("common.windows")} {i + 1} {tSettings("settings.restore_open")}{w.target.kind})</Button>)}
    <label>{tSettings("settings.preset_json")}<textarea aria-label={tSettings("settings.preset_json")} rows={5} value={json} onInput={e => setJson(e.currentTarget.value)} /></label>
    <div class="preset-actions"><Button onClick={() => attempt(() => setJson(JSON.stringify(parsePreset(JSON.stringify(capture())), null, 2)))}>{tSettings("settings.export_preset")}</Button>
    <Button disabled={!json.trim()} onClick={() => attempt(() => { const next = parsePreset(json); setPreset(next); restoreLayout(next); })}>{tSettings("settings.import_preset")}</Button></div>
    {message && <p role="status" aria-label={tSettings("settings.preset_status")}>{message}</p>}
  </SettingsSection>;
}
