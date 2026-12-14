import { useState } from "preact/hooks";
import type { AttachmentRef } from "../application/ports.ts";
import { size } from "../domain/size.ts";
import { AttachmentFileView } from "./AttachmentFileView.tsx";
import { AttachmentThumb } from "./AttachmentThumb.tsx";
import { ImageLightbox } from "./ImageLightbox.tsx";

/** In the chat: what was sent along; tap for the picture — oder den Betrachter für alles andere (EPIC-P92). */
export function AttachmentChips({ refs, hostId }: { refs: AttachmentRef[]; hostId?: string | null }) {
  const [open, setOpen] = useState<AttachmentRef | null>(null);
  const images = refs.filter((a) => a.kind === "image");
  const documents = refs.filter((a) => a.kind !== "image");
  return (
    <div class="attachment-chips">
      {images.map((a) => (
        <AttachmentThumb key={a.id} attachment={a} onOpen={() => setOpen(a)} hostId={hostId} />
      ))}
      {documents.map((a) => (
        <button key={a.id} type="button" class="attachment-chip" onClick={() => setOpen(a)}>
          📄 <strong>{a.name}</strong> <span class="dim">{size(a.bytes)}</span>
        </button>
      ))}
      {open &&
        (open.kind === "image" ? (
          <ImageLightbox attachment={open} onClose={() => setOpen(null)} hostId={hostId} />
        ) : (
          <AttachmentFileView attachment={open} onClose={() => setOpen(null)} hostId={hostId} />
        ))}
    </div>
  );
}
