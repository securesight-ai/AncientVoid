import { useEffect, useRef, useState } from "preact/hooks";
import type { FileMeta } from "@ancientvoid/contracts";
import { HEX_PAGE_BYTES, TEXT_PAGE_BYTES, hexRows } from "../domain/files-model.ts";
import type { FilesApi } from "./ports.ts";

export interface SourcePage {
  offset: number;
  length: number;
  text: string;
  nextOffset: number | null;
  startLine: number | null;
}

/** Ein Lesefehler mit „geändert“ heißt: die Datei wurde unter uns neu geschrieben. */
export function readFailure(err: unknown, onStale: () => void): string {
  const message = err instanceof Error ? err.message : "Lesen fehlgeschlagen";
  if (/geändert/.test(message)) onStale();
  return message;
}

/**
 * EPIC-P46 T46.7/T46.8: der Abschnitt ab `at`. Offline ausgefallenes Nachladen wird gemeldet und nach dem
 * Reconnect automatisch nachgeholt; geladene Abschnitte bleiben sichtbar.
 */
export function useSourcePage(api: FilesApi, target: string, meta: FileMeta, at: number, onStale: () => void) {
  const [page, setPage] = useState<SourcePage | null>(null);
  const [error, setError] = useState("");
  const [offlineNote, setOfflineNote] = useState("");
  const pendingOffline = useRef(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const on = () => {
      if (!pendingOffline.current) return;
      pendingOffline.current = false;
      setOfflineNote("");
      setRetry((n) => n + 1);
    };
    window.addEventListener("online", on);
    return () => window.removeEventListener("online", on);
  }, []);

  useEffect(() => {
    let alive = true;
    setError("");
    api
      .codeRange(target, meta.path, { offset: at, length: TEXT_PAGE_BYTES, rev: meta.revision, as: "text", encoding: meta.encoding })
      .then((r) => alive && setPage({ offset: r.offset, length: r.length, text: r.text ?? "", nextOffset: r.nextOffset, startLine: r.startLine }))
      .catch((err) => {
        if (!alive) return;
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          pendingOffline.current = true;
          setOfflineNote("Offline — dieser Bereich ist noch nicht geladen; er folgt automatisch nach dem Reconnect.");
          return;
        }
        setError(readFailure(err, onStale));
      });
    return () => {
      alive = false;
    };
  }, [target, meta.path, meta.revision, at, retry]);
  return { page, error, offlineNote };
}

/** Byte-Offset der Zeile `line` in der Revision der Datei. */
export const locateLine = (api: FilesApi, target: string, meta: FileMeta, line: number) => api.codeLine(target, meta.path, line, meta.revision);

/** Suche über die ganze Datei (hostseitig), ab `startByte`. */
export const findInFile = (api: FilesApi, target: string, meta: FileMeta, query: string, startByte: number, caseSensitive: boolean) =>
  api.codeFind(target, meta.path, query, startByte, meta.revision, caseSensitive);

/** Hex-Seite ab `at`; Bytes kommen als Base64 und werden zu Zeilen. */
export function useHexPage(api: FilesApi, target: string, meta: FileMeta, at: number, onStale: () => void) {
  const [rows, setRows] = useState<{ offset: string; hex: string; ascii: string }[] | null>(null);
  const [len, setLen] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    setError("");
    api
      .codeRange(target, meta.path, { offset: at, length: HEX_PAGE_BYTES, rev: meta.revision, as: "bytes" })
      .then((r) => {
        if (!alive) return;
        setLen(r.length);
        setRows(hexRows(r.base64 ?? "", r.offset));
      })
      .catch((err) => alive && setError(readFailure(err, onStale)));
    return () => {
      alive = false;
    };
  }, [target, meta.path, meta.revision, at]);
  return { rows, len, error };
}
