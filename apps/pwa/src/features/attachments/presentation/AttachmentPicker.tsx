import { Button } from "../../../shared/ui/index.ts";
import { useState } from "preact/hooks";
import type { AttachmentRecord, AttachmentRef } from "../application/ports.ts";
import { useAttachmentPicker } from "../application/use-attachment-picker.ts";
import { extractionGrund, extractionKurz } from "../domain/extraction.ts";
import { size } from "../domain/size.ts";
import { AttachmentThumb } from "./AttachmentThumb.tsx";
import { ImageLightbox } from "./ImageLightbox.tsx";
import { tAttachments } from "../i18n.ts";

/** Büroklammer als ein durchgehender Draht statt des Emojis, das jedes Gerät anders zeichnet. */
const ClipGlyph = () => (
  <svg class="composer-glyph" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M20 11.300l-8.100 8.100a5 5 0 0 1-7.100-7.100l8.400-8.400a3.350 3.350 0 0 1 4.750 4.750l-8.350 8.350a1.700 1.700 0 0 1-2.400-2.400l7.400-7.400" />
  </svg>
);

/** The paperclip: pick, upload, watch the extraction, remove. */
export function AttachmentPicker({
  attachments,
  onChange,
  disabled,
  hostId,
}: {
  attachments: AttachmentRecord[];
  onChange: (next: AttachmentRecord[]) => void;
  disabled?: boolean;
  hostId?: string | null;
}) {
  const [vorschau, setVorschau] = useState<AttachmentRef | null>(null);
  const { input, uploading, setUploading, pick } = useAttachmentPicker(attachments, onChange, disabled, hostId);

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label={tAttachments("attachments.attach_files")}
        data-testid="attachment-input"
        onChange={(e) => void pick(Array.from((e.target as HTMLInputElement).files ?? []))}
      />
      <Button
        disabled={disabled}
        onClick={() => input.current?.click()}
        title={tAttachments("attachments.attach_files_images")}
        aria-label={tAttachments("attachments.add_attachment")}
      >
        <ClipGlyph />
      </Button>
      {(attachments.length > 0 || uploading.length > 0) && (
        <div class="attachment-chips">
          {attachments.map((a) => (
            <span
              key={a.id}
              class={`attachment-chip ${a.extraction.status}${a.kind === "image" ? " rich" : ""}`}
              data-testid="attachment-chip"
              title={extractionGrund(a)}
            >
              {a.kind === "image" && (
                <AttachmentThumb
                  compact
                  attachment={{ id: a.id, name: a.name, mimeType: a.mimeType, kind: a.kind, bytes: a.bytes }}
                  onOpen={() => setVorschau(a)}
                />
              )}
              <span class="attachment-meta">
                <strong>{a.name}</strong>{" "}
                <span class="dim">
                  {size(a.bytes)} · {extractionKurz(a)}
                </span>
              </span>
              <button
                type="button"
                class="attachment-remove"
                aria-label={`${a.name} entfernen`}
                onClick={() => onChange(attachments.filter((x) => x.id !== a.id))}
              >
                ×
              </button>
            </span>
          ))}
          {uploading.map((u) => (
            <span
              key={u.id}
              class={`attachment-chip ${"error" in u && u.error ? "failed" : "pending"}`}
              data-testid="attachment-chip"
            >
              <strong>{u.name}</strong> <span class="dim">{"error" in u && u.error ? u.error : "lädt hoch…"}</span>
              {"error" in u && u.error && (
                <button
                  type="button"
                  class="attachment-remove"
                  aria-label={`${u.name} entfernen`}
                  onClick={() => setUploading((x) => x.filter((y) => y.id !== u.id))}
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      {vorschau && <ImageLightbox attachment={vorschau} onClose={() => setVorschau(null)} hostId={hostId} />}
    </>
  );
}
