import { t } from "../../../shared/i18n/index.ts";
import { Sheet, Button } from "../../../shared/ui/index.ts";
import { useEffect, useState } from "preact/hooks";
import { composerShell } from "../application/frame.ts";
import type { ComposerClient, ComposerSkillOrAgent } from "../application/ports.ts";
import {
  loadSelectedWorkflow,
  rememberedSkill,
  saveSelectedSkill,
  saveSelectedWorkflow,
} from "../application/frame.ts";
import { tComposer } from "../i18n.ts";

export type SelectedSkill = { kind: "skill" | "agent"; name: string };

/**
 * The "Senden mit …" launcher: a chip showing the current selection
 * (always visible, per the user's own requirement — "so dass man nicht
 * immer auswählen muss aber kann") that opens an overlay listing the
 * target project's real skills/agents on tap. Selecting one closes the
 * overlay and persists it as this project's new default.
 */
export function SkillPicker({
  project,
  supported,
  selection,
  onChange,
  api,
}: {
  project: string;
  /** ADR-0018: the harness takes skills or agents (features). Without,
   * the overlay says so up front instead of offering a dead picker
   * (AC-P1.5-12). */
  supported: boolean;
  selection: SelectedSkill | null;
  onChange: (s: SelectedSkill | null) => void;
  api: ComposerClient;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ComposerSkillOrAgent[] | null>(null);
  const [error, setError] = useState("");

  // A selection made for a different adapter (e.g. an "agent" chosen
  // while claude was picked, then the user switches to codex) must not
  // silently keep applying — clear it rather than send something the
  // adapter can't act on.
  useEffect(() => {
    if (selection && !supported) onChange(null);
  }, [supported]);

  // BUG-0107 (Skill-Picker-Flake): Die Abfrage feuerte beim Öffnen mit
  // projekt-"" (Projektliste noch nicht geladen) → 400 „project query param
  // required" dauerhaft im Sheet, kein Nachfeuern. Jetzt: erst mit Projekt
  // fragen und automatisch nachfeuern, wenn das Projekt eintrifft/wechselt.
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

  const openOverlay = () => {
    if (!supported) return;
    setError("");
    setOpen(true);
  };

  const pick = (item: ComposerSkillOrAgent) => {
    if (item.kind !== "skill" && item.kind !== "agent") return; // "workflow" never populated, see api.ts
    const next: SelectedSkill = { kind: item.kind, name: item.name };
    onChange(next);
    saveSelectedSkill(project, next);
    setOpen(false);
  };

  const clear = () => {
    onChange(null);
    saveSelectedSkill(project, null);
    setOpen(false);
  };

  // EPIC-P51 T51.6: Esc schließt, Fokus rein/Tab-Falle/zurück auf den Auslöser.
  useEffect(() => {
    if (!open) return;
    return composerShell().registerShortcut("skillpicker.close", (e) => {
      e.preventDefault();
      setOpen(false);
    });
  }, [open]);

  if (!supported) {
    return (
      <div class="skill-chip dim" title={tComposer("composer.not_available")}>
        {tComposer("composer.skills_unavailable")}
      </div>
    );
  }

  return (
    <div>
      <Button onClick={openOverlay} class="skill-chip">
        {selection ? `${selection.kind === "agent" ? t("common.kind_agent") : t("common.kind_skill")}: ${selection.name}` : tComposer("composer.add_skill_agent")}
      </Button>

      {open && (
        <Sheet open onClose={() => setOpen(false)} label={tComposer("composer.choose_skill")}>
            <div class="row" style="justify-content: space-between; align-items: center">
              <strong>{tComposer("composer.send_with")}</strong>
              <Button onClick={() => setOpen(false)}>
                ✕
              </Button>
            </div>
            {error && <div style="color: var(--err)">{error}</div>}
            {!project && items === null ? (
              <div class="dim">{tComposer("composer.project_loading")}</div>
            ) : items === null && !error ? (
              <div class="dim">{t("common.loading_short")}</div>
            ) : items && items.length === 0 ? (
              <div class="dim">{tComposer("composer.no_skills_found")}</div>
            ) : (
              <div class="skill-list">
                {items
                  ?.filter((item) => item.kind === "skill" || item.kind === "agent")
                  .map((item) => (
                  <button
                    key={`${item.kind}:${item.name}`}
                    type="button"
                    class={`skill-item ${selection?.kind === item.kind && selection?.name === item.name ? "active" : ""}`}
                    onClick={() => pick(item)}
                  >
                    <div class="row" style="justify-content: space-between">
                      <strong>{item.name}</strong>
                      <span class="dim" style="font-size: calc(10px * var(--font-scale, 1))">{item.kind}</span>
                    </div>
                    <div class="dim" style="font-size: calc(11px * var(--font-scale, 1))">{item.description}</div>
                  </button>
                ))}
              </div>
            )}
            <Button onClick={clear}>
              {tComposer("composer.send_without_skill")}
            </Button>
        </Sheet>
      )}
    </div>
  );
}
