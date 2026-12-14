import type { ComponentChildren } from "preact";
import { t } from "../../../shared/i18n/index.ts";
import { Button } from "../../../shared/ui/index.ts";
import type { ComposerAttachment } from "../application/ports.ts";
import { renderAttachmentPicker, renderShelfButton } from "../application/frame.ts";
import { SourceChips, SourcePreviewNote } from "./SourceChips.tsx";
import { WandGlyph } from "./WandGlyph.tsx";

export function ComposerActions(props: {
  value: string;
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
  const {
    value,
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
            {renderAttachmentPicker({
              attachments,
              onChange: onAttachmentsChange,
              ...(disabled !== undefined ? { disabled } : {}),
              ...(hostId !== undefined ? { hostId } : {}),
            })}
          </span>
        )}
        {renderShelfButton({ ...(disabled !== undefined ? { disabled } : {}) })}
        {value !== "" && (
          <Button
            icon
            class="composer-clear"
            aria-label={t("composer.clear_input")}
            title={t("composer.clear_input")}
            disabled={disabled}
            onClick={() => onChange("")}
          >
            ×
          </Button>
        )}
        <Button
          aria-pressed={expanded}
          aria-label={expanded ? t("composer.shrink_input") : t("composer.maximize_input")}
          title={expanded ? t("composer.unmaximize_input") : t("composer.enlarge_input")}
          disabled={disabled}
          onClick={() => setExpanded((v) => !v)}
          icon
          class="composer-expand"
        >
          {expanded ? "⤡" : "⤢"}
        </Button>
        {enhancing ? (
          <span class="enhance-spinner" role="status" aria-label={t("composer.prompt_being_improved")} data-testid="enhance-spinner" />
        ) : (
          <Button
            aria-label={t("composer.improve")}
            onClick={enhance}
            disabled={disabled || !enhanceSupported || !value.trim()}
            title={enhanceSupported ? t("composer.improve_title") : t("composer.not_available")}
            icon
            class="icon-btn composer-more"
          >
            <WandGlyph />
          </Button>
        )}
        {extraActions}
      </div>
    </>
  );
}
