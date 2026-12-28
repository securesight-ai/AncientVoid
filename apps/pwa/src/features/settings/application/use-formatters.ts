import { useEffect, useState } from "preact/hooks";
import type { FormatterSettings, FormatterView } from "@ancientvoid/contracts";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "./frame-context.ts";

/** Formatter je Sprache (EPIC-P128 T128.22). Jede Änderung wird sofort gespeichert; gezeigt wird, was der Hub zurückgibt. */
export function useFormatters() {
  const { api } = useSettingsFrame();
  const [view, setView] = useState<FormatterView | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (call: () => Promise<FormatterView>) => {
    setSaving(true);
    setError(null);
    try {
      setView(await call());
    } catch (err) {
      setError(err instanceof Error ? err.message : tSettings("settings.settings_unreachable"));
    } finally {
      setSaving(false);
    }
  };
  useEffect(() => { void run(() => api.formatters()); }, []);

  const save = (patch: Partial<FormatterSettings>) => {
    if (!view) return;
    const tools = Object.fromEntries(view.languages.filter((l) => l.choice !== "auto").map((l) => [l.id, l.choice]));
    void run(() => api.saveFormatters({ onSave: view.onSave, tools, ...patch }));
  };
  const choose = (language: string, choice: string) => {
    if (!view) return;
    const chosen = view.languages.map((l) => [l.id, l.id === language ? choice : l.choice] as const);
    save({ tools: Object.fromEntries(chosen.filter(([, c]) => c !== "auto")) });
  };
  return { view, saving, error, choose, setOnSave: (onSave: boolean) => save({ onSave }), refresh: () => void run(() => api.formatters()) };
}
