import { t } from "../../../shared/i18n/index.ts";
import { useComposerFrame } from "../application/frame-context.ts";
import type { ComposerSourceRef } from "../application/ports.ts";
import { tComposer } from "../i18n.ts";

/**
 * EPIC-P43.5 T43.5-1: sichtbare Quellenchips über dem Eingabefeld.
 */
export function SourceChips({ target }: { target: string }) {
  const composerFrame = useComposerFrame();
  const sources = composerFrame.shell.useSources(target);
  if (sources.length === 0) return null;
  return (
    <div class="source-chips" data-testid="source-chips">
      {sources.map((s, i) => (
        <Chip key={s.id} source={s} index={i + 1} target={target} />
      ))}
    </div>
  );
}

function Chip({ source, index, target }: { source: ComposerSourceRef; index: number; target: string }) {
  const shell = useComposerFrame().shell;
  return (
    <span class={`source-chip kind-${source.kind}`} data-kind={source.kind}>
      <span class="source-chip-label" title={source.excerpt ?? source.label}>
        {index}. {source.label}
      </span>
      {source.hash && (
        <button type="button" class="source-jump link-btn" aria-label={tComposer("composer.view_source", { label: source.label })} onClick={() => shell.jumpToSource(source)}>
          ↗
        </button>
      )}
      <button type="button" class="source-remove" aria-label={tComposer("composer.remove_source", { label: source.label })} onClick={() => shell.removeSource(target, source.id)}>
        ×
      </button>
    </span>
  );
}

/** Mitgesendet-Antworttext: identisch zum Block im Prompt (Vorschau-Pflicht). */
export function SourcePreviewNote({ target }: { target: string }) {
  const shell = useComposerFrame().shell;
  const sources = shell.useSources(target);
  if (sources.length === 0) return null;
  return (
    <div class="source-preview" data-testid="source-preview">
      <div class="dim source-preview-head">
        {tComposer("composer.sent_with_next")}
        {sources.length} {t("composer.source")}
        {sources.length > 1 ? "n" : ""}):
      </div>
      <pre class="source-preview-block">{shell.sourcesBlock(sources)}</pre>
    </div>
  );
}
