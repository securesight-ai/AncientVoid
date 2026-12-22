import { t } from "../../../shared/i18n/index.ts";
import { useAttachmentRef } from "../application/use-attachment-ref.ts";
import { AttachmentFileView } from "./AttachmentFileView.tsx";
import { ImageLightbox } from "./ImageLightbox.tsx";
import { LightboxShell } from "./LightboxShell.tsx";
import { tAttachments } from "../i18n.ts";

/**
 * Der Deep-Link eines Anhangs (`#/anhang/<id>` oder `…/sessions/<id>/anhang/<id>`) —
 * genau der Link, den ein Agent zu einem Bild mitschickt. Das Geraet oeffnet ihn mit
 * seinem eigenen Token, deshalb steht in der URL nichts, was man weitergeben duerfte.
 */
export function AttachmentRouteView({
  attachmentId,
  onClose,
  hostId,
}: {
  attachmentId: string;
  onClose: () => void;
  hostId?: string | null;
}) {
  const ref = useAttachmentRef(attachmentId, hostId);
  if (ref === "fehler") {
    return (
      <LightboxShell title={attachmentId} onClose={onClose}>
        <div class="attachment-lightbox-note">{tAttachments("attachments.image_failed")}</div>
      </LightboxShell>
    );
  }
  if (!ref) {
    return (
      <LightboxShell title={t("common.loading_dots")} onClose={onClose}>
        <div class="dim">{t("common.loading_dots")}</div>
      </LightboxShell>
    );
  }
  return ref.kind === "image" ? (
    <ImageLightbox attachment={ref} onClose={onClose} hostId={hostId} />
  ) : (
    <AttachmentFileView attachment={ref} onClose={onClose} hostId={hostId} />
  );
}
