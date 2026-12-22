import { useEffect, useState } from "preact/hooks";
import { useAttachmentsFrame } from "./frame-context.ts";
import type { AttachmentRef } from "./ports.ts";

/** Lädt die Kopfdaten eines Anhangs für den Deep-Link; `"fehler"`, wenn der Hub ihn nicht liefert. */
export function useAttachmentRef(attachmentId: string, hostId?: string | null): AttachmentRef | "fehler" | null {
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
  return ref;
}
