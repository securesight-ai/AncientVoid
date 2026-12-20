import type { SkillSuggestion } from "@ancientvoid/contracts";
import { useEffect, useState } from "preact/hooks";
import { fmtDateTime } from "../../../shared/i18n/format.ts";
import { Button } from "../../../shared/ui/index.ts";
import { useSkillSuggestionsFrame } from "../application/frame-context.ts";
import { localDay, noteShown, pickSuggestion } from "../domain/suggestions.ts";
import { tSkillSuggestions } from "../i18n.ts";

const stepsText = (commands: readonly string[]): string => commands.map((command, i) => `${i + 1}. ${command}`).join("\n");

/**
 * EPIC-P114 T114.9 (§3.5): die Vorschlagskarte eines Projekts in der Übersicht. Sie zeigt Ablauf,
 * Häufigkeit und Sessions. „Anlegen“ öffnet „Neue Session“ mit vorbereitetem Auftrag — der Hub
 * schreibt keine Skills. Höchstens eine neue Karte je Projekt und Tag, eine Gezeigte kommt nicht
 * wieder (PM114-7); „Nicht mehr vorschlagen“ meldet die Ablehnung an den Hub.
 */
export function SkillSuggestionCard({ project }: { project: string }) {
  const { api, shell, shown } = useSkillSuggestionsFrame();
  const [suggestion, setSuggestion] = useState<SkillSuggestion | null>(null);
  const [open, setOpen] = useState(false);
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

  const order = () => {
    if (!suggestion) return;
    const params = { hits: suggestion.hits, sessions: suggestion.sessions, steps: stepsText(suggestion.commands) };
    const text =
      suggestion.action === "extend"
        ? tSkillSuggestions("skill-suggestions.order_extend", { ...params, skill: suggestion.skill ?? "" })
        : tSkillSuggestions("skill-suggestions.order_create", params);
    shell.openOrder(project, text);
  };

  if (dismissed || (!suggestion && !failure)) return null;

  return (
    <aside class="skill-suggestion" data-testid="skill-suggestion" aria-label={tSkillSuggestions("skill-suggestions.title")}>
      {failure === "load" && (
        <div class="reply-error" role="alert">
          {tSkillSuggestions("skill-suggestions.unreachable")}
        </div>
      )}
      {suggestion && (
        <>
          <div class="skill-suggestion-head">
            <strong>{tSkillSuggestions("skill-suggestions.title")}</strong>
            <span class="dim">{tSkillSuggestions("skill-suggestions.frequency", { hits: suggestion.hits, sessions: suggestion.sessions })}</span>
          </div>
          <ol class="skill-suggestion-steps">
            {(open ? suggestion.commands : suggestion.commands.slice(0, 2)).map((command, i) => (
              <li key={`${i}:${command}`}>{command}</li>
            ))}
            {!open && suggestion.commands.length > 2 && (
              <li class="dim" aria-hidden="true">
                …
              </li>
            )}
          </ol>
          {open && (
            <dl class="skill-suggestion-details">
              <dt>{tSkillSuggestions("skill-suggestions.last_seen")}</dt>
              <dd>{suggestion.lastSeenAt ? fmtDateTime(suggestion.lastSeenAt) : "—"}</dd>
              <dt>{tSkillSuggestions("skill-suggestions.script_name")}</dt>
              <dd>{suggestion.scriptName}</dd>
              {suggestion.skill && (
                <>
                  <dt>{tSkillSuggestions("skill-suggestions.skill")}</dt>
                  <dd>{suggestion.skill}</dd>
                </>
              )}
            </dl>
          )}
          <div class="skill-suggestion-actions">
            <Button size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? tSkillSuggestions("skill-suggestions.less") : tSkillSuggestions("skill-suggestions.view")}
            </Button>
            <Button size="sm" variant="primary" onClick={order}>
              {suggestion.action === "extend" ? tSkillSuggestions("skill-suggestions.extend") : tSkillSuggestions("skill-suggestions.create")}
            </Button>
            <Button size="sm" variant="subtle" disabled={busy} onClick={() => void dismiss()}>
              {tSkillSuggestions("skill-suggestions.dismiss")}
            </Button>
          </div>
          {failure === "dismiss" && (
            <div class="reply-error" role="alert">
              {tSkillSuggestions("skill-suggestions.dismiss_failed")}
            </div>
          )}
        </>
      )}
    </aside>
  );
}
