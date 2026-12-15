import type { PromptRecommendation } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { engineLabel, skippedNote } from "../domain/engine-label.ts";
import type { ComposerClient, EnhancePreview as Preview } from "../application/ports.ts";
import { SkillRecommendCard } from "./SkillRecommendCard.tsx";
import { tComposer } from "../i18n.ts";

export function EnhancePreviewBlock(props: {
  preview: Preview;
  recommendation: PromptRecommendation | null;
  recommendError: string;
  recommendBusy: boolean;
  project: string;
  adapter: string;
  value: string;
  keepOriginal: () => void;
  acceptEnhanced: () => void;
  recommendNote: (item: PromptRecommendation) => string;
  setRecommendation: (r: PromptRecommendation | null) => void;
  applyRecommendation: (persist: boolean, next?: PromptRecommendation | null) => void;
  api: ComposerClient;
}) {
  const {
    preview,
    recommendation,
    recommendError,
    recommendBusy,
    project,
    adapter,
    value,
    keepOriginal,
    acceptEnhanced,
    recommendNote,
    setRecommendation,
    applyRecommendation,
    api,
  } = props;

  return (
    <>
      <div class="enhance-preview">
        <div>
          <div class="dim" style="font-size: calc(11px * var(--font-scale, 1))">
            {tComposer("composer.original")}
          </div>
          <div class="enhance-preview-text">{preview.original}</div>
        </div>
        <div>
          <div class="dim" style="font-size: calc(11px * var(--font-scale, 1))">
            {tComposer("composer.improved")}
            {preview.engine ? ` · ${engineLabel(preview.engine)}` : ""}
            {preview.costUsd !== undefined ? ` · $${preview.costUsd.toFixed(4)}` : ""} ·{" "}
            {(preview.latencyMs / 1000).toFixed(1)}s
          </div>
          {skippedNote(preview.skipped) && <div class="enhance-skipped">{skippedNote(preview.skipped)}</div>}
          <div class="enhance-preview-text">{preview.enhanced}</div>
        </div>
        <div class="row" style="gap: 8px">
          <Button onClick={keepOriginal}>{tComposer("composer.send_original")}</Button>
          <Button onClick={acceptEnhanced} variant="primary">
            {tComposer("composer.apply_improved")}
          </Button>
        </div>
      </div>

      {recommendation && (
        <SkillRecommendCard
          key={`${recommendation.mode}:${recommendation.kind}:${recommendation.name}`}
          recommendation={recommendation}
          project={project}
          adapter={adapter}
          prompt={preview.enhanced ?? value}
          busy={recommendBusy}
          noteFor={recommendNote}
          error={recommendError}
          onDismiss={() => setRecommendation(null)}
          onUse={(persist, next) => void applyRecommendation(persist, next)}
          api={api}
        />
      )}
    </>
  );
}
