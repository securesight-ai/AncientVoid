import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import type { PromptRecommendation } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import type { ComposerClient, ComposerSkillArtifact } from "../application/ports.ts";
import { skillArtifactCalls } from "../application/skill-artifact-calls.ts";
import { ARTIFACT_NAME, engineLabel, newArtifactDraft, renameDraft, skippedNote } from "../domain/engine-label.ts";
import { tComposer } from "../i18n.ts";

/**
 * EPIC-P68 T68.6 (ADR-0089 §3): the recommendation shows what already
 * exists before anything new is written. `match`/`update` load the current
 * file; *Anpassen* edits it in place (saved against its hash), *Anpassung
 * vorschlagen* lets the model draft the edit, nothing is written without
 * *Datei speichern*. `create` opens the draft editable before it is created.
 */
export function SkillRecommendCard({
  recommendation,
  project,
  adapter,
  prompt,
  busy,
  noteFor,
  error,
  onDismiss,
  onUse,
  api,
}: {
  recommendation: PromptRecommendation;
  project: string;
  adapter: string;
  /** The (enhanced) prompt — the request a revision should serve. */
  prompt: string;
  busy: boolean;
  noteFor: (item: PromptRecommendation) => string;
  error: string;
  onDismiss: () => void;
  /** `next` overrides the recommendation (a new file, an edited draft). */
  onUse: (persist: boolean, next: PromptRecommendation) => void;
  api: ComposerClient;
}) {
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

  const readOnly = artifact?.layer === "base" || current.layer === "base";
  const kindLabel = current.kind === "agent" ? t("common.kind_agent") : current.kind === "workflow" ? tComposer("composer.workflow") : t("common.kind_skill");
  const heading =
    current.mode === "match" ? tComposer("composer.recommend_kind", { "kind": kindLabel }) : current.mode === "update" ? tComposer("composer.suggestion_adjust", { "kind": kindLabel }) : tComposer("composer.suggestion_create", { "kind": kindLabel });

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

  const nameValid = ARTIFACT_NAME.test(current.name);
  const use = (persist: boolean) => onUse(persist, current.mode === "create" ? { ...current, draft } : current);
  const anyBusy = busy || saving || revising;

  return (
    <div class="recommend-card">
      <div class="recommend-meta">{heading}</div>
      {current.mode === "create" ? (
        <label class="recommend-name">
          <span class="recommend-meta">{t("composer.name")}</span>
          <input
            class="recommend-name-input"
            value={current.name}
            aria-invalid={nameValid ? undefined : true}
            onInput={(e) => {
              const name = (e.currentTarget as HTMLInputElement).value.trim();
              setCurrent({ ...current, name });
              setDraft((d) => renameDraft(d, name));
            }}
          />
        </label>
      ) : (
        <strong>{current.name}</strong>
      )}
      <div class="recommend-desc">{current.description}</div>
      <div class="recommend-meta">{current.reason}</div>
      <div class="recommend-meta">{noteFor(current)}</div>
      {readOnly && <div class="recommend-meta">{tComposer("composer.base_skill_readonly")}</div>}

      {existing && !editing && artifact && (
        <details class="recommend-current" open={current.mode === "update"}>
          <summary>{tComposer("composer.current_content")} {artifact.path}</summary>
          <pre class="recommend-content">{artifact.content}</pre>
        </details>
      )}
      {loadError && <div class="composer-notice err">{loadError}</div>}

      {editing && (
        <textarea
          class="recommend-editor"
          aria-label={current.mode === "create" ? tComposer("composer.draft") : tComposer("composer.edit_file")}
          value={draft}
          onInput={(e) => setDraft((e.currentTarget as HTMLTextAreaElement).value)}
          rows={10}
        />
      )}
      {status && <div class="recommend-meta">{status}</div>}
      {(cardError || error) && <div class="composer-notice err">{cardError || error}</div>}

      {editing && existing ? (
        <div class="row">
          <Button disabled={anyBusy} onClick={() => setEditing(false)}>
            {t("common.cancel")}
          </Button>
          <Button aria-busy={revising} disabled={anyBusy} onClick={() => void revise()} class={revising ? "busy" : undefined}>
            {revising ? t("common.loading_dots") : tComposer("composer.suggest_adjustment")}
          </Button>
          <Button aria-busy={saving} disabled={anyBusy || !draft.trim()} onClick={() => void save()} variant="primary" class={saving ? "busy" : undefined}>
            {saving ? t("common.loading_dots") : tComposer("composer.save_file")}
          </Button>
        </div>
      ) : (
        <>
          {existing && !readOnly && (
            <div class="row">
              <Button disabled={anyBusy || !artifact} onClick={startEdit}>
                {tComposer("composer.adapt")}
              </Button>
              {current.mode === "update" && (
                <Button disabled={anyBusy} onClick={createInstead}>
                  {tComposer("composer.create_anyway")}
                </Button>
              )}
            </div>
          )}
          <div class="row">
            <Button disabled={anyBusy} onClick={onDismiss}>
              {t("composer.discard")}
            </Button>
            <Button aria-busy={busy} disabled={anyBusy || (current.mode === "create" && (!nameValid || !draft.trim()))} onClick={() => use(false)} class={busy ? "busy" : undefined}>
              {busy ? t("common.loading_dots") : tComposer("composer.use")}
            </Button>
            <Button
              aria-busy={busy}
              disabled={anyBusy || (current.mode === "create" && (!nameValid || !draft.trim()))}
              onClick={() => use(true)}
              variant="primary"
              class={busy ? "busy" : undefined}
            >
              {busy ? t("common.loading_dots") : tComposer("composer.set_default")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
