import { useState } from "preact/hooks";
import type { PromptRecommendation } from "@ancientvoid/contracts";
import { isEnhanceSupported, recommendationPrefix } from "../domain/enhance-support.ts";
import { useComposerFrame } from "./frame-context.ts";
import type { ComposerClient, EnhancePreview } from "./ports.ts";
import { tComposer } from "../i18n.ts";

/** Verbessern + Empfehlung + Feedback (T1.5-8 / EPIC-P68). */
export function useEnhance(opts: {
  api: ComposerClient;
  adapter: string;
  project: string;
  value: string;
  onChange: (v: string) => void;
  adapterEnhance?: boolean;
  onUseRecommendation?: (item: { kind: "skill" | "agent"; name: string }) => void;
}) {
  const composerFrame = useComposerFrame();
  const { api, adapter, project, value, onChange, adapterEnhance, onUseRecommendation } = opts;
  const enhanceSupported = isEnhanceSupported(adapter, adapterEnhance);
  const [enhancing, setEnhancing] = useState(false);
  const [enhanceError, setEnhanceError] = useState("");
  const [preview, setPreview] = useState<EnhancePreview | null>(null);
  const [recommendation, setRecommendation] = useState<PromptRecommendation | null>(null);
  const [recommendError, setRecommendError] = useState("");
  const [recommendBusy, setRecommendBusy] = useState(false);

  const enhance = async () => {
    if (!project.trim() || !value.trim()) return;
    setEnhanceError("");
    setRecommendError("");
    setEnhancing(true);
    try {
      const result = await api.enhancePrompt(adapter, project, value);
      setPreview({
        original: value,
        enhanced: result.enhanced,
        costUsd: result.costUsd,
        latencyMs: result.latencyMs,
        ...(result.engine ? { engine: result.engine } : {}),
        ...(result.skipped ? { skipped: result.skipped } : {}),
      });
      setRecommendation(null);
      try {
        setRecommendation(await api.recommendPrompt(project, result.enhanced));
      } catch (err) {
        setRecommendError(err instanceof Error ? err.message : tComposer("composer.recommend_failed"));
      }
    } catch (err) {
      setEnhanceError(err instanceof Error ? err.message : tComposer("composer.improve_failed"));
    } finally {
      setEnhancing(false);
    }
  };

  const logFeedback = (decision: "accepted" | "rejected") => {
    if (!preview) return;
    api
      .recordOptimizerFeedback({
        adapter,
        project,
        original: preview.original,
        enhanced: preview.enhanced,
        decision,
        ...(preview.costUsd !== undefined ? { costUsd: preview.costUsd } : {}),
        latencyMs: preview.latencyMs,
        ...(preview.engine ? { engine: preview.engine.kind === "local" ? "local" : preview.engine.id } : {}),
      })
      .catch(() => undefined);
  };

  const acceptEnhanced = () => {
    logFeedback("accepted");
    if (preview) onChange(preview.enhanced);
    setPreview(null);
  };

  const keepOriginal = () => {
    logFeedback("rejected");
    setPreview(null);
    setRecommendation(null);
  };

  const applyRecommendation = async (persist: boolean, chosen: PromptRecommendation | null = recommendation) => {
    const recommendation = chosen;
    if (!recommendation) return;
    setRecommendError("");
    setRecommendBusy(true);
    try {
      if (recommendation.mode === "create") {
        if (!recommendation.draft) throw new Error(tComposer("composer.suggestion_no_draft"));
        await api.saveArtifact({
          project,
          kind: recommendation.kind,
          name: recommendation.name,
          description: recommendation.description,
          draft: recommendation.draft,
        });
      }
      const base = preview?.enhanced ?? value;
      if (
        onUseRecommendation &&
        adapter === "claude" &&
        (recommendation.kind === "skill" || recommendation.kind === "agent")
      ) {
        onChange(base);
        onUseRecommendation({ kind: recommendation.kind, name: recommendation.name });
        if (persist) composerFrame.stores.saveSelectedSkill(project, { kind: recommendation.kind, name: recommendation.name });
      } else {
        const line = recommendationPrefix(recommendation.kind, recommendation.name);
        onChange(base.startsWith(line) ? base : `${line}${base}`);
        if (persist && (recommendation.kind === "skill" || recommendation.kind === "agent")) {
          composerFrame.stores.saveSelectedSkill(project, { kind: recommendation.kind, name: recommendation.name });
        }
        if (persist && recommendation.kind === "workflow") composerFrame.stores.saveSelectedWorkflow(project, recommendation.name);
      }
      if (preview) logFeedback("accepted");
      setPreview(null);
      setRecommendation(null);
    } catch (err) {
      setRecommendError(err instanceof Error ? err.message : tComposer("composer.recommend_failed"));
    } finally {
      setRecommendBusy(false);
    }
  };

  const recommendNote = (item: PromptRecommendation) =>
    item.kind === "workflow"
      ? tComposer("composer.workflow_no_call")
      : adapter !== "claude"
        ? tComposer("composer.adapter_no_direct")
        : item.mode === "create"
          ? tComposer("composer.use_creates_file")
          : tComposer("composer.use_applies");

  return {
    enhanceSupported,
    enhancing,
    enhanceError,
    preview,
    recommendation,
    setRecommendation,
    recommendError,
    recommendBusy,
    enhance,
    acceptEnhanced,
    keepOriginal,
    applyRecommendation,
    recommendNote,
  };
}
