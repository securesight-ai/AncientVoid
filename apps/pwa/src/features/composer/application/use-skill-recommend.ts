import { useEffect, useState } from "preact/hooks";
import type { PromptRecommendation } from "@ancientvoid/contracts";
import type { ComposerClient, ComposerSkillArtifact } from "./ports.ts";
import { skillArtifactCalls } from "./skill-artifact-calls.ts";
import { engineLabel, newArtifactDraft, renameDraft, skippedNote } from "../domain/engine-label.ts";
import { tComposer } from "../i18n.ts";

/** EPIC-P68 T68.6 (ADR-0089 §3): Zustand der Empfehlungskarte. `match`/`update` laden die vorhandene Datei,
 * *Anpassen* bearbeitet sie (gespeichert gegen ihren Hash), *Anpassung vorschlagen* lässt das Modell den
 * Entwurf schreiben; nichts wird ohne `save` geschrieben. `create` öffnet den Entwurf bearbeitbar. */
export function useSkillRecommend(recommendation: PromptRecommendation, project: string, adapter: string, prompt: string, api: ComposerClient) {
  const calls = skillArtifactCalls(api, project);
  const [current, setCurrent] = useState<PromptRecommendation>(recommendation);
  const [artifact, setArtifact] = useState<ComposerSkillArtifact | null>(null);
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState(recommendation.mode === "create");
  const [draft, setDraft] = useState(recommendation.draft ?? "");
  const [revising, setRevising] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [cardError, setCardError] = useState("");

  const existing = current.mode !== "create";
  const load = async () => {
    setLoadError("");
    try {
      const next = await calls.load(current.kind, current.name);
      setArtifact(next);
      return next;
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : tComposer("composer.file_unreadable"));
      return null;
    }
  };
  useEffect(() => {
    if (existing) void load();
  }, [current.kind, current.name, current.mode]);

  const startEdit = () => {
    if (!artifact) return;
    setDraft(artifact.content);
    setStatus("");
    setCardError("");
    setEditing(true);
  };

  const revise = async () => {
    setCardError("");
    setRevising(true);
    try {
      const result = await calls.revise(current.kind, current.name, prompt, adapter);
      if (artifact && result.baseHash !== artifact.hash) {
        await load();
        setEditing(false);
        setCardError(tComposer("composer.file_changed"));
        return;
      }
      setDraft(result.draft);
      const skipped = skippedNote(result.skipped);
      setStatus(tComposer("composer.suggestion_engine", { "engine": engineLabel(result.engine), "skipped": skipped ? ` — ${skipped}` : "" }));
    } catch (err) {
      setCardError(err instanceof Error ? err.message : tComposer("composer.suggest_failed"));
    } finally {
      setRevising(false);
    }
  };

  const save = async () => {
    if (!artifact) return;
    setCardError("");
    setSaving(true);
    try {
      const saved = await calls.save(current.kind, current.name, draft, artifact.hash);
      setArtifact({ ...artifact, content: draft.endsWith("\n") ? draft : `${draft}\n`, hash: saved.hash });
      setStatus(tComposer("composer.saved_path", { "path": saved.path }));
      setEditing(false);
    } catch (err) {
      const conflict = (err as { status?: number }).status === 409;
      setCardError(conflict ? tComposer("composer.file_changed") : err instanceof Error ? err.message : tComposer("composer.save_failed"));
      if (conflict) {
        await load();
        setEditing(false);
      }
    } finally {
      setSaving(false);
    }
  };

  /** Premortem 5: the near-duplicate guess may be wrong — a new file stays possible. */
  const createInstead = () => {
    // A taken name answers 409 on create; the field stays editable.
    const name = `${current.name}-2`;
    const next: PromptRecommendation = { mode: "create", kind: current.kind, name, description: current.description, reason: tComposer("composer.new_instead"), draft: null };
    setCurrent(next);
    setArtifact(null);
    setDraft(newArtifactDraft(current.kind, name, current.description, prompt));
    setStatus("");
    setEditing(true);
  };

  /** Der Name eines neuen Eintrags ändert sich: der Entwurf zieht den Namen mit. */
  const rename = (name: string) => {
    setCurrent({ ...current, name });
    setDraft((d) => renameDraft(d, name));
  };

  return { current, artifact, loadError, editing, setEditing, draft, setDraft, revising, saving, status, cardError, existing, startEdit, revise, save, createInstead, rename };
}
