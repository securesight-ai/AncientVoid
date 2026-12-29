import type { ComponentChildren } from "preact";
import { Button } from "../../../shared/ui/index.ts";
import type { ComposerAttachment } from "../application/ports.ts";
import { useComposerFrame } from "../application/frame-context.ts";
import { SourceChips, SourcePreviewNote } from "./SourceChips.tsx";
import { ComposerGlyph } from "./ComposerGlyph.tsx";
import { WandGlyph } from "./WandGlyph.tsx";
import { tComposer } from "../i18n.ts";

export function ComposerActions(props: {
  value: string;
  project: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  attachments?: ComposerAttachment[];
  onAttachmentsChange?: (next: ComposerAttachment[]) => void;
  hostId?: string | null;
  sourceTarget?: string;
  expanded: boolean;
  setExpanded: (v: boolean | ((e: boolean) => boolean)) => void;
  enhancing: boolean;
  enhanceSupported: boolean;
  enhance: () => void;
  extraActions?: ComponentChildren;
}) {
  const composerFrame = useComposerFrame();
  const {
    value,
    project,
    onChange,
    disabled,
    attachments,
    onAttachmentsChange,
    hostId,
    sourceTarget,
    expanded,
    setExpanded,
    enhancing,
    enhanceSupported,
    enhance,
    extraActions,
  } = props;

  return (
    <>
      {sourceTarget && <SourceChips target={sourceTarget} />}
      {sourceTarget && <SourcePreviewNote target={sourceTarget} />}
      <div class="composer-actions">
        {attachments && onAttachmentsChange && (
          <span class="composer-attachments">
            {composerFrame.shell.renderAttachmentPicker({
              attachments,
              onChange: onAttachmentsChange,
              ...(disabled !== undefined ? { disabled } : {}),
              ...(hostId !== undefined ? { hostId } : {}),
            })}
          </span>
        )}
        {composerFrame.shell.renderShelfButton({ ...(disabled !== undefined ? { disabled } : {}) })}
        {value !== "" && (
          <Button
            icon
            class="composer-clear"
            aria-label={tComposer("composer.clear_input")}
            title={tComposer("composer.clear_input")}
            disabled={disabled}
            onClick={() => onChange("")}
          >
            <ComposerGlyph name="leeren" />
          </Button>
        )}
        <Button
          aria-pressed={expanded}
          aria-label={expanded ? tComposer("composer.shrink_input") : tComposer("composer.maximize_input")}
          title={expanded ? tComposer("composer.unmaximize_input") : tComposer("composer.enlarge_input")}
          disabled={disabled}
          onClick={() => setExpanded((v) => !v)}
          icon
          class="composer-expand"
        >
          <ComposerGlyph name={expanded ? "klein" : "gross"} />
        </Button>
        {enhancing ? (
          <span class="enhance-spinner" role="status" aria-label={tComposer("composer.prompt_being_improved")} data-testid="enhance-spinner" />
        ) : (
          <Button
            aria-label={tComposer("composer.improve")}
            onClick={enhance}
            disabled={disabled || !enhanceSupported || !project.trim() || !value.trim()}
            title={enhanceSupported ? tComposer("composer.improve_title") : tComposer("composer.not_available")}
            icon
            class="composer-more"
          >
            <WandGlyph />
          </Button>
        )}
        {extraActions && <span class="composer-send-group">{extraActions}</span>}
      </div>
    </>
  );
}
