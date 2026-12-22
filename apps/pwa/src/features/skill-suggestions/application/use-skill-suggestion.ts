import { useEffect, useState } from "preact/hooks";
import type { SkillSuggestion } from "@ancientvoid/contracts";
import { useSkillSuggestionsFrame } from "./frame-context.ts";
import { localDay, noteShown, pickSuggestion } from "../domain/suggestions.ts";

/** Die Vorschlagskarte eines Projekts (EPIC-P114 T114.9): höchstens eine neue Karte je Projekt und Tag, eine
 * gezeigte kommt nicht wieder (PM114-7); „Nicht mehr vorschlagen“ meldet die Ablehnung an den Hub. */
export function useSkillSuggestion(project: string) {
  const { api, shown } = useSkillSuggestionsFrame();
  const [suggestion, setSuggestion] = useState<SkillSuggestion | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<"load" | "dismiss" | null>(null);

  useEffect(() => {
    let alive = true;
    void api
      .list(project)
      .then((view) => {
        if (!alive) return;
        const today = localDay(new Date());
        const memory = shown.read();
        const next = pickSuggestion(view.suggestions, memory, project, today);
        if (!next) return;
        shown.write(noteShown(memory, project, next.id, today));
        setSuggestion(next);
      })
      .catch(() => {
        if (alive) setFailure("load");
      });
    return () => {
      alive = false;
    };
  }, []);

  const dismiss = async () => {
    if (!suggestion) return;
    setBusy(true);
    setFailure(null);
    try {
      await api.dismiss(project, suggestion.id);
      setDismissed(true);
    } catch {
      setFailure("dismiss");
    } finally {
      setBusy(false);
    }
  };

  return { suggestion, dismissed, busy, failure, dismiss };
}
