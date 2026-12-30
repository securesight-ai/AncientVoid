import { useState } from "preact/hooks";
import { dedupeAttachments } from "../domain/attachments.ts";
import { uploadAttachments, type ChatUploadResult } from "./attachments.ts";
import type { ChatAttachmentPort, ChatAttachmentRef } from "./ports.ts";

/** Der Hinweis, warum eine Datei nicht mitgeht — als Schlüssel, die Fläche spricht ihn aus. */
export type ChatUploadNote = "chat.attach_too_big" | "chat.attach_empty" | "chat.attach_failed";

const HINWEIS: Record<NonNullable<ChatUploadResult["failure"]>, ChatUploadNote> = {
  too_big: "chat.attach_too_big",
  empty_file: "chat.attach_empty",
  failed: "chat.attach_failed",
};

/**
 * Chat-Fassade — die Anhänge einer Frage.
 *
 * Hochladen, behalten, Vorschau zeigen und die erzeugten Object-URLs wieder freigeben wohnt
 * hier in der Anwendung; die Fläche fragt nur ab, was mitgeht und welcher Hinweis dransteht
 * (Architektur-Regel N25).
 */
export function useChatAttachments(port: ChatAttachmentPort) {
  /** Hochgeladene Anhänge dieser Frage — noch nicht abgesendet. */
  const [attached, setAttached] = useState<ChatAttachmentRef[]>([]);
  const [note, setNote] = useState<ChatUploadNote | null>(null);
  const [uploading, setUploading] = useState(false);
  /** Kleine Vorschaubilder, je Anhang-Id — nur von echten Bilddateien, nie ein erfundenes Bild. */
  const [previews, setPreviews] = useState<Record<string, string>>({});

  /** Die Object-URLs freigeben, die die Vorschau hält; leere Liste meint alle. */
  function freigeben(ids: string[]): void {
    if (typeof URL.revokeObjectURL === "function") {
      ids.forEach((id) => {
        const url = previews[id];
        if (url) URL.revokeObjectURL(url);
      });
    }
    setPreviews((prev) => (ids.length === 0 ? {} : Object.fromEntries(Object.entries(prev).filter(([key]) => !ids.includes(key)))));
  }

  const pick = (files: File[]): void => {
    if (files.length === 0) return;
    setUploading(true);
    setNote(null);
    uploadAttachments(port, files, (result) => {
      if (result.failure !== null) setNote(HINWEIS[result.failure]);
      if (result.refs.length === 0) {
        setUploading(false);
        return;
      }
      setAttached((prev) => dedupeAttachments([...prev, ...result.refs]));
      // Ein eingefügtes Bild ist vorher zu sehen — die Datei bleibt, wo sie ist.
      if (typeof URL.createObjectURL === "function") {
        const neue: Record<string, string> = {};
        result.refs.forEach((ref, index) => {
          const datei = files[index];
          if (datei && datei.type.startsWith("image/")) neue[ref.id] = URL.createObjectURL(datei);
        });
        if (Object.keys(neue).length > 0) setPreviews((prev) => ({ ...prev, ...neue }));
      }
      setUploading(false);
    });
  };

  const remove = (id: string): void => {
    freigeben([id]);
    setAttached((prev) => prev.filter((one) => one.id !== id));
  };

  /** Nach dem Senden hält nichts mehr an der Frage. */
  const clear = (): void => {
    freigeben([]);
    setAttached([]);
  };

  /** Nicht gesendet: die Anhänge gehören wieder zur Frage (ohne Vorschaubild, das ist schon freigegeben). */
  const restore = (refs: readonly ChatAttachmentRef[]): void => setAttached((prev) => dedupeAttachments([...refs, ...prev]));

  return { attached, note, uploading, previews, pick, remove, clear, restore };
}
