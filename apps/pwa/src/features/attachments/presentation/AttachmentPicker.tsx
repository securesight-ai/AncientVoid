import { Button } from "../../../shared/ui/index.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import { onExternalAttach } from "../../../shared/session/attach-external.ts";
import type { AttachmentRecord, AttachmentRef } from "../application/ports.ts";
import { useAttachmentsFrame } from "../application/frame-context.ts";
import { extractionGrund, extractionKurz } from "../domain/extraction.ts";
import { size } from "../domain/size.ts";
import { AttachmentThumb } from "./AttachmentThumb.tsx";
import { ImageLightbox } from "./ImageLightbox.tsx";
import { tAttachments } from "../i18n.ts";

type Item = AttachmentRecord | { id: string; name: string; uploading: true; error?: string };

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
  const attachmentsFrame = useAttachmentsFrame();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<Item[]>([]);
  const [vorschau, setVorschau] = useState<AttachmentRef | null>(null);
  const latest = useRef(attachments);
  latest.current = attachments;

  // Poll until every extraction is settled.
  useEffect(() => {
    if (!attachments.some((a) => a.extraction.status === "pending")) return;
    const timer = setTimeout(() => {
      const api = attachmentsFrame.api.forHost(hostId);
      void Promise.all(
        latest.current.map((a) =>
          a.extraction.status === "pending" ? api.attachment(a.id).catch(() => a) : a,
        ),
      ).then(onChange);
    }, 1000);
    return () => clearTimeout(timer);
  }, [attachments, onChange, hostId]);

  const pick = async (dateien: File[]) => {
    if (dateien.length === 0) return;
    const api = attachmentsFrame.api.forHost(hostId);
    for (const file of dateien) {
      const key = `${file.name}-${file.size}-${Date.now()}`;
      setUploading((u) => [...u, { id: key, name: file.name, uploading: true }]);
      try {
        const record = await api.uploadAttachment(file);
        if (!latest.current.some((a) => a.id === record.id)) onChange([...latest.current, record]);
        setUploading((u) => u.filter((x) => x.id !== key));
      } catch (err) {
        setUploading((u) =>
          u.map((x) => (x.id === key ? { ...x, error: err instanceof Error ? err.message : "Upload fehlgeschlagen" } : x)),
        );
      }
    }
    if (input.current) input.current.value = "";
  };

  // ADR-0093: auch ein Bild aus der Ablage nimmt denselben Weg (Hochladen, Lese-Status).
  useEffect(() => {
    if (disabled) return;
    return onExternalAttach((datei) => void pick([datei]));
  }, [disabled]);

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
        class="attach-btn"
      >
        📎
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
