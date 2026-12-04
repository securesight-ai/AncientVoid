import type { ComponentChildren } from "preact";
import { t } from "../../../shared/i18n/index.ts";
import { Button } from "../../../shared/ui/index.ts";
import { openClipboardShelf } from "../../../shared/clipboard-shelf.ts";
import type { AttachmentRecord } from "../../../shared/api.ts";
import { AttachmentPicker } from "../../attachments/Attachments.tsx";
import { ShelfGlyph, useShelfCount } from "../../clipboard/ClipboardShelf.tsx";
import { SourceChips, SourcePreviewNote } from "./SourceChips.tsx";
import { WandGlyph } from "./WandGlyph.tsx";

export function ComposerActions(props: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  attachments?: AttachmentRecord[];
  onAttachmentsChange?: (next: AttachmentRecord[]) => void;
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
    sourceTarget,
    expanded,
    setExpanded,
    enhancing,
    enhanceSupported,
    enhance,
    extraActions,
  } = props;
  const shelfCount = useShelfCount();

  return (
    <>
      {sourceTarget && <SourceChips target={sourceTarget} />}
      {sourceTarget && <SourcePreviewNote target={sourceTarget} />}
      <div class="composer-actions">
        {attachments && onAttachmentsChange && (
          <span class="composer-attachments">
            <AttachmentPicker
              attachments={attachments}
              onChange={onAttachmentsChange}
              {...(disabled !== undefined ? { disabled } : {})}
            />
          </span>
        )}
        <Button
          icon
          class={shelfCount > 0 ? "composer-shelf has-items" : "composer-shelf"}
          data-testid="clipboard-open"
          onClick={openClipboardShelf}
          aria-label={shelfCount > 0 ? t("composer.shelf_open_n", { n: shelfCount }) : t("composer.shelf_empty")}
          title={shelfCount > 0 ? t("composer.shelf_tooltip", { n: shelfCount }) : t("composer.shelf_none")}
        >
          <ShelfGlyph />
          {shelfCount > 0 && (
            <span class="shelf-badge" data-testid="clipboard-count" aria-hidden="true">
              {shelfCount > 9 ? "9+" : shelfCount}
            </span>
          )}
        </Button>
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
          <span
            class="enhance-spinner"
            role="status"
            aria-label={t("composer.prompt_being_improved")}
            data-testid="enhance-spinner"
          />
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
