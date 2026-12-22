import type { AttachmentRef } from "../application/ports.ts";
import { size } from "../domain/size.ts";
import { useObjectUrl } from "../application/use-object-url.ts";
import { tAttachments } from "../i18n.ts";

/**
 * Ein Bild in der Chat-Zeile: echtes Vorschaubild statt Chip, ein Tipp darauf oeffnet
 * das Vollbild. Die Vorschau haelt eine feste Hohe — der Chat springt nicht, wenn die
 * Bytes eintreffen.
 */
export function AttachmentThumb({
  attachment,
  onOpen,
  compact,
  hostId,
}: {
  attachment: AttachmentRef;
  onOpen: () => void;
  compact?: boolean;
  hostId?: string | null;
}) {
  const { url, fehlgeschlagen } = useObjectUrl(attachment.id, hostId);
  return (
    <button
      type="button"
      class="attachment-thumb"
      onClick={onOpen}
      data-testid="attachment-thumb"
      aria-label={`${tAttachments("attachments.open_image")}: ${attachment.name}`}
    >
      <span class="attachment-thumb-frame">
        {url ? <img src={url} alt="" loading="lazy" /> : <span class="attachment-thumb-ph">{fehlgeschlagen ? "⚠︎" : "…"}</span>}
      </span>
      {!compact && (
        <span class="attachment-thumb-meta">
          <strong>{attachment.name}</strong> <span class="dim">{size(attachment.bytes)}</span>
        </span>
      )}
    </button>
  );
}
