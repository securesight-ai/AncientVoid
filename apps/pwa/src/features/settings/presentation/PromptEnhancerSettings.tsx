import { useEffect, useState } from "preact/hooks";
import type { PromptEnhancerPreferences, PromptEnhancerSettings as Preferences } from "@ancientvoid/contracts";
import { Button, Field, Select, Switch } from "../../../shared/ui/index.ts";
import { SettingRow, SettingsSection } from "./parts.tsx";
import { tSettings, tSettingsDynamic } from "../i18n.ts";
import { useSettingsFrame } from "../application/frame-context.ts";


export function PromptEnhancerSettings() {
  const settingsFrame = useSettingsFrame();
  const [data, setData] = useState<PromptEnhancerPreferences | null>(null);
  const [saved, setSaved] = useState<Preferences | null>(null);
  const [model, setModel] = useState("");
  const [models, setModels] = useState<{ value: string; label: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<"saved" | "loadError" | "saveError" | null>(null);
  useEffect(() => {
    let current = true;
    settingsFrame.api.promptEnhancerSettings().then((result) => {
      if (!current) return;
      setData(result);
      setSaved(result.settings);
      setModel(result.settings.engine.kind === "adapter" ? result.settings.engine.model ?? "" : "");
    }).catch(() => { if (current) setNotice("loadError"); });
    return () => { current = false; };
  }, []);

  const engine = data?.settings.engine;
  const selection = engine?.kind === "adapter" ? engine.id : "";
  const modelChoice = data?.engines.some(({ id, modelChoice }) => id === selection && modelChoice) ?? false;
  useEffect(() => {
    let current = true;
    setModels([]);
    if (modelChoice) {
      settingsFrame.api.adapterModels(selection).then(({ models }) => {
        if (current) setModels((models ?? []).map((entry) => ({ value: entry.id, label: entry.label ?? entry.id })));
      }).catch(() => { /* The model ID can also be entered directly. */ });
    }
    return () => { current = false; };
  }, [selection, modelChoice]);
  const options = data?.engines.map(({ id }) => ({ value: id, label: id })) ?? [];
  if (selection && !options.some(({ value }) => value === selection)) {
    options.unshift({ value: selection, label: tSettings("settings.enhancer.unavailable", { id: selection }) });
  }
  const source = data?.settings.knowledgeSource;
  const sources = data?.knowledgeSources.map(({ id, label }) => ({ value: id, label })) ?? [];
  if (source && !sources.some(({ value }) => value === source)) {
    sources.unshift({ value: source, label: tSettings("settings.enhancer.unavailable", { id: source }) });
  }
  const values: Preferences | null = data && {
    engine: selection ? { kind: "adapter", id: selection, ...(model.trim() && { model: model.trim() }) } : { kind: "auto" },
    scan: data.settings.scan,
    ...(data.settings.knowledgeSource !== undefined && { knowledgeSource: data.settings.knowledgeSource }),
  };
  const refresh = async () => {
    if (!values) return;
    setSaving(true);
    setNotice(null);
    try {
      const result = await settingsFrame.api.savePromptEnhancerSettings(values);
      setData(result);
      setSaved(result.settings);
      setNotice("saved");
    } catch {
      setNotice("saveError");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsSection title={tSettings("settings.enhancer.title")} testid="settings-enhancer">
      {data && (
        <>
          <Select label={tSettings("settings.enhancer.engine")} value={selection} disabled={saving}
            options={[{ value: "", label: tSettings("settings.enhancer.auto") }, ...options]}
            onChange={(id) => {
              if (id === selection) return;
              setNotice(null);
              setModel("");
              setData({ ...data, settings: { ...data.settings, engine: id ? { kind: "adapter", id } : { kind: "auto" } } });
            }} />
          {modelChoice && (
            <>
              {models.length > 0 && (
                <Select label={tSettings("settings.enhancer.models")} value={models.some(({ value }) => value === model) ? model : ""}
                  options={[{ value: "", label: tSettings("settings.enhancer.modelDefault") }, ...models]} disabled={saving}
                  onChange={(value) => { setModel(value); setNotice(null); }} />
              )}
              <Field label={tSettings("settings.enhancer.model")} value={model} disabled={saving} maxLength={200}
                onInput={(value) => { setModel(value); setNotice(null); }} />
            </>
          )}
          <SettingRow label={tSettings("settings.enhancer.scan")} hint={tSettings("settings.enhancer.scanHint")}>
            <Switch label={tSettings("settings.enhancer.scan")} checked={data.settings.scan} disabled={saving} onChange={(scan) => {
              setNotice(null);
              setData({ ...data, settings: { ...data.settings, scan } });
            }} />
          </SettingRow>
          {sources.length > 0 && (
            <Select label={tSettings("settings.enhancer.knowledge")} hint={tSettings("settings.enhancer.knowledgeHint")}
              value={source ?? ""} disabled={saving}
              options={[
                { value: "", label: tSettings("settings.enhancer.knowledgeOff") },
                ...sources,
              ]}
              onChange={(id) => {
                setNotice(null);
                setData({ ...data, settings: { ...data.settings, knowledgeSource: id || null } });
              }} />
          )}
          <Button disabled={saving || JSON.stringify(values) === JSON.stringify(saved)} onClick={() => void refresh()}>
            {tSettings("settings.enhancer.save")}
          </Button>
        </>
      )}
      {notice && <p role={notice === "saved" ? "status" : "alert"}>{tSettingsDynamic(`settings.enhancer.${notice}`)}</p>}
    </SettingsSection>
  );
}
