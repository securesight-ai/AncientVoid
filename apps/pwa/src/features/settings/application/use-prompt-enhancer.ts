import { useEffect, useState } from "preact/hooks";
import type { PromptEnhancerPreferences, PromptEnhancerSettings as Preferences } from "@ancientvoid/contracts";
import { useSettingsFrame } from "./frame-context.ts";

/** Einstellungen des Prompt-Verbesserers laden, Modellliste je Engine holen, speichern. */
export function usePromptEnhancer() {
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

  return { data, setData, saved, model, setModel, models, saving, notice, setNotice, selection, modelChoice, values, refresh };
}
