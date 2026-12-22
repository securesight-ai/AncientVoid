import { Button, Field, Select, Switch } from "../../../shared/ui/index.ts";
import { SettingRow, SettingsSection } from "./parts.tsx";
import { tSettings, tSettingsDynamic } from "../i18n.ts";
import { usePromptEnhancer } from "../application/use-prompt-enhancer.ts";


export function PromptEnhancerSettings() {
  const { data, setData, saved, model, setModel, models, saving, notice, setNotice, selection, modelChoice, values, refresh } = usePromptEnhancer();
  const options = data?.engines.map(({ id }) => ({ value: id, label: id })) ?? [];
  if (selection && !options.some(({ value }) => value === selection)) {
    options.unshift({ value: selection, label: tSettings("settings.enhancer.unavailable", { id: selection }) });
  }
  const source = data?.settings.knowledgeSource;
  const sources = data?.knowledgeSources.map(({ id, label }) => ({ value: id, label })) ?? [];
  if (source && !sources.some(({ value }) => value === source)) {
    sources.unshift({ value: source, label: tSettings("settings.enhancer.unavailable", { id: source }) });
  }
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
