import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { ChatFile } from "../domain/files.ts";
import type { ChatFilesPort } from "./frame.ts";

export interface ChatFilesView {
  /** Pfad der Datei, die gerade kommt. */
  busy: string | null;
  /** Pfad der Datei, die nicht mehr zu holen war. */
  failed: string | null;
  save(file: Pick<ChatFile, "name" | "path" | "attachmentId">): void;
}

/** Herunterladen aus dem Chat: ein Tipp, kein Wechsel der Ansicht. */
export function useChatFiles(port: ChatFilesPort, sessionId: string | null): ChatFilesView {
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const save = useCallback(
    (file: Pick<ChatFile, "name" | "path" | "attachmentId">): void => {
      if (sessionId === null) return;
      setBusy(file.path);
      setFailed(null);
      port.save(sessionId, file).then(
        () => setBusy(null),
        () => {
          setBusy(null);
          setFailed(file.path);
        },
      );
    },
    [port, sessionId],
  );
  return { busy, failed, save };
}

export interface ChatShownImage {
  url: string;
  name: string;
}

/**
 * Die Großansicht. Sie legt einen Schritt in den Verlauf des Browsers: Die Zurück-Geste am Handy schließt das Bild und
 * verlässt nicht die Unterhaltung.
 */
export function useChatImage(): { shown: ChatShownImage | null; show(image: ChatShownImage): void; close(): void } {
  const [shown, setShown] = useState<ChatShownImage | null>(null);
  const open = useRef(false);
  useEffect(() => {
    const back = (): void => {
      open.current = false;
      setShown(null);
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const show = useCallback((image: ChatShownImage): void => {
    if (!open.current) window.history.pushState(null, "", window.location.href);
    open.current = true;
    setShown(image);
  }, []);
  const close = useCallback((): void => {
    if (open.current) window.history.back();
  }, []);
  return { shown, show, close };
}
