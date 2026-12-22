import { useEffect, useState } from "preact/hooks";
import type { ComposerClient, ComposerSkillOrAgent } from "./ports.ts";
import { tComposer } from "../i18n.ts";

/** Die Skills und Agents des Projekts für den „Senden mit …“-Auswahlbogen.
 * BUG-0107 (Skill-Picker-Flake): Die Abfrage feuerte beim Öffnen mit Projekt "" (Projektliste noch nicht
 * geladen) → 400 „project query param required“ dauerhaft im Sheet. Jetzt: erst mit Projekt fragen und
 * automatisch nachfeuern, wenn das Projekt eintrifft/wechselt. */
export function useSkillItems(api: Pick<ComposerClient, "skills">, open: boolean, project: string) {
  const [items, setItems] = useState<ComposerSkillOrAgent[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open || items !== null || !project || error) return;
    let alive = true;
    api
      .skills(project)
      .then((res) => alive && setItems(res.items))
      .catch((err) => alive && setError(err instanceof Error ? err.message : tComposer("composer.skills_load_failed")));
    return () => {
      alive = false;
    };
  }, [open, project, items, error]);
  return { items, error, clearError: () => setError("") };
}
