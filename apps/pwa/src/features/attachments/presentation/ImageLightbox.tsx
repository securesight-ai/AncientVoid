import { t } from "../../../shared/i18n/index.ts";
import type { AttachmentRef } from "../application/ports.ts";
import { size } from "../domain/size.ts";
import { LightboxShell } from "./LightboxShell.tsx";
import { useObjectUrl } from "../application/use-object-url.ts";
import { tAttachments } from "../i18n.ts";

/** Vollbild fuer ein Bild: ein Tipp oeffnet, ein Tipp am Rand, ✕ oder Esc schliesst. */
export function ImageLightbox({
  attachment,
  onClose,
  hostId,
}: {
  attachment: AttachmentRef;
  onClose: () => void;
  hostId?: string | null;
}) {
  const { url, fehlgeschlagen } = useObjectUrl(attachment.id, hostId);
  return (
    <LightboxShell
      title={attachment.name}
      meta={size(attachment.bytes)}
      onClose={onClose}
      {...(url ? { download: { href: url, name: attachment.name } } : {})}
    >
      {fehlgeschlagen ? (
        <div class="attachment-lightbox-note">{tAttachments("attachments.image_failed")}</div>
      ) : url ? (
        <img src={url} alt={attachment.name} data-testid="attachment-lightbox-img" />
      ) : (
        <div class="dim">{t("common.loading_dots")}</div>
      )}
    </LightboxShell>
  );
}
