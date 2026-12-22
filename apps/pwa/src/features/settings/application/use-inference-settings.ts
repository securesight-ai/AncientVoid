import { useEffect, useState } from "preact/hooks";
import type { InferenceModelStatus } from "@ancientvoid/contracts";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "./frame-context.ts";

/** BUG-0258: Anbindung des Inferenz-Modells; der Schlüssel nur als Dateireferenz (ADR-0011). */
export function useInferenceSettings() {
  const settingsFrame = useSettingsFrame();
  const [status, setStatus] = useState<InferenceModelStatus | null>(null);
  const [url, setUrl] = useState("");
  const [model, setModel] = useState("");
  const [apiKeyFile, setApiKeyFile] = useState("");
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const reload = () => void settingsFrame.api.inferenceModelStatus().then((s) => {
    setStatus(s);
    setUrl(s.url ?? "");
    setModel(s.model ?? "");
  }).catch(() => setStatus(null));

  useEffect(reload, []);

  const save = async () => {
    setSaving(true);
    setNote(null);
    try {
      await settingsFrame.api.inferenceModelSet({
        url: url.trim() || null,
        model: model.trim() || null,
        ...(apiKeyFile.trim() ? { apiKeyFile: apiKeyFile.trim() } : {}),
      });
      reload();
      setNote(tSettings("settings.settings.saved"));
    } catch (err) {
      setNote(err instanceof Error ? err.message : tSettings("settings.settings.error"));
    } finally {
      setSaving(false);
    }
  };

  return { status, url, setUrl, model, setModel, apiKeyFile, setApiKeyFile, saving, note, save };
}
