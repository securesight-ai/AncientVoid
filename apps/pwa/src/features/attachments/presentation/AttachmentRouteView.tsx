import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import type { AttachmentRef } from "../application/ports.ts";
import { useAttachmentsFrame } from "../application/frame-context.ts";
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
  const attachmentsFrame = useAttachmentsFrame();
  const [ref, setRef] = useState<AttachmentRef | "fehler" | null>(null);
  useEffect(() => {
    const api = attachmentsFrame.api.forHost(hostId);
    let lebt = true;
    void api.attachment(attachmentId).then(
      (a) => {
        if (!lebt) return;
        setRef({ id: a.id, name: a.name, mimeType: a.mimeType, kind: a.kind, bytes: a.bytes });
      },
      () => {
        if (lebt) setRef("fehler");
      },
    );
    return () => {
      lebt = false;
    };
  }, [attachmentId, hostId]);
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
