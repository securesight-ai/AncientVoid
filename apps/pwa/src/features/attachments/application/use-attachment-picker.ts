import { useEffect, useRef, useState } from "preact/hooks";
import { onExternalAttach } from "../../../shared/session/attach-external.ts";
import { useAttachmentsFrame } from "./frame-context.ts";
import type { AttachmentRecord } from "./ports.ts";

export type PickerItem = AttachmentRecord | { id: string; name: string; uploading: true; error?: string };

const POLL_MS = 1000;

/** Büroklammer: Dateien wählen, hochladen, die Lesung beobachten, entfernen. */
export function useAttachmentPicker(
  attachments: AttachmentRecord[],
  onChange: (next: AttachmentRecord[]) => void,
  disabled: boolean | undefined,
  hostId: string | null | undefined,
) {
  const attachmentsFrame = useAttachmentsFrame();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<PickerItem[]>([]);
  const latest = useRef(attachments);
  latest.current = attachments;

  // Poll until every extraction is settled.
  useEffect(() => {
    if (!attachments.some((a) => a.extraction.status === "pending")) return;
    const timer = setTimeout(() => {
      const api = attachmentsFrame.api.forHost(hostId);
      void Promise.all(
        latest.current.map((a) => (a.extraction.status === "pending" ? api.attachment(a.id).catch(() => a) : a)),
      ).then(onChange);
    }, POLL_MS);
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

  return { input, uploading, setUploading, pick };
}
