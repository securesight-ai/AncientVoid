import { t } from "../../../shared/i18n/index.ts";
import { createPortal } from "preact/compat";
import { useLayoutEffect } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import type { AttachmentRef } from "../application/ports.ts";
import { useAttachmentsFrame } from "../application/frame-context.ts";
import { size } from "../domain/size.ts";
import { useOverlayFocus } from "./use-overlay-focus.ts";

/**
 * EPIC-P92: ein Anhang im **Betrachter** (EPIC-P46) statt im Auslesetext — Quelltext, Markdown,
 * CSV, PDF, Office, Archiv, Medien, Hex und Download, dieselben Ansichten wie eine Datei aus
 * dem Arbeitsordner. Vollbild über allem; der Token bleibt im Header.
 */
export function AttachmentFileView({
  attachment,
  onClose,
  hostId,
}: {
  attachment: AttachmentRef;
  onClose: () => void;
  hostId?: string | null;
}) {
  const attachmentsFrame = useAttachmentsFrame();
  const { ref } = useOverlayFocus<HTMLDivElement>(true);
  useLayoutEffect(() => {
    const zu = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", zu);
    return () => document.removeEventListener("keydown", zu);
  }, [onClose]);
  return createPortal(
    <div
      ref={ref}
      class="attachment-lightbox stage-fill"
      data-testid="attachment-file-view"
      role="dialog"
      aria-modal="true"
      aria-label={attachment.name}
      tabindex={-1}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div class="attachment-lightbox-bar">
        <span class="attachment-lightbox-name">
          <strong>{attachment.name}</strong> <span class="dim">{size(attachment.bytes)}</span>
        </span>
        <span class="attachment-lightbox-actions">
          <Button onClick={onClose} aria-label={t("common.close")}>
            ✕
          </Button>
        </span>
      </div>
      <div class="attachment-lightbox-stage">
        {attachmentsFrame.renderFileViewer({
          target: `attachment=${attachment.id}`,
          path: attachment.id,
          displayName: attachment.name,
          hostId: hostId ?? null,
          source: "attachment",
          initialMode: "rendered",
        })}
      </div>
    </div>,
    document.body,
  );
}
