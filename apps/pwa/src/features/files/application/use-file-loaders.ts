import { useEffect, useState } from "preact/hooks";
import type { CodeFile, FileMeta } from "@ancientvoid/contracts";
import { formatBytes } from "../domain/files-model.ts";
import type { FilesApi } from "./ports.ts";

/** Rohbytes einer Datei als Blob-URL; die URL wird beim Verlassen freigegeben. `path === null` lädt nichts. */
export function useRawUrl(api: FilesApi, target: string, path: string | null, rev: string, fallback = "Vorschau fehlgeschlagen", extraDeps: unknown[] = []) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (path === null) return;
    let alive = true;
    let made: string | null = null;
    api.codeRawUrl(target, path, rev)
      .then((u) => {
        made = u;
        if (alive) setUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : fallback));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [target, path, rev, ...extraDeps]);
  return { url, error };
}

/** Ein Lesevorgang je Datei; ein Fehler wird zu `{ error }`, solange die Ansicht noch eingehängt ist. */
function useFileRead<T>(read: () => Promise<T>, fallback: string, deps: unknown[]): T | { error: string } | null {
  const [res, setRes] = useState<T | { error: string } | null>(null);
  useEffect(() => {
    let alive = true;
    read().then((r) => alive && setRes(r)).catch((e) => alive && setRes({ error: e instanceof Error ? e.message : fallback }));
    return () => { alive = false; };
  }, deps);
  return res;
}

export const useArchiveListing = (api: FilesApi, target: string, meta: FileMeta) =>
  useFileRead(() => api.codeArchive(target, meta.path), "Archiv nicht lesbar", [target, meta.path, meta.revision]);

export const useOfficeDocument = (api: FilesApi, target: string, meta: FileMeta) =>
  useFileRead(() => api.codeOffice(target, meta.path), "Dokument nicht lesbar", [target, meta.path, meta.revision]);

/** BUG-0191: Datei-Inhalt einer Git-Revision; gelöschte Pfade löst der Server über den Parent auf. */
export function useHistoricalFile(api: FilesApi, target: string, path: string, sha: string) {
  const [file, setFile] = useState<CodeFile | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    setFile(null);
    setError("");
    api
      .codeFileAt(target, path, sha)
      .then((f) => {
        if (alive) setFile(f);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : "Historie-Datei nicht lesbar");
      });
    return () => {
      alive = false;
    };
  }, [api, target, path, sha]);
  return { file, error };
}

/** Ganze Textdatei laden (Abschnitt für Abschnitt), mit Obergrenze — sonst ehrliche Meldung statt Teil-Ansicht. */
export function useWholeText(api: FilesApi, target: string, meta: FileMeta, maxBytes: number, onStale: () => void) {
  const [state, setState] = useState<{ text: string } | { error: string } | null>(null);
  useEffect(() => {
    let alive = true;
    setState(null);
    if (meta.bytes > maxBytes) {
      setState({ error: `${formatBytes(meta.bytes)} sind für diese Ansicht zu groß (Grenze ${formatBytes(maxBytes)}). „Text“ liest die Datei abschnittsweise.` });
      return;
    }
    (async () => {
      let text = "";
      let offset = meta.bomBytes;
      for (let guard = 0; guard < 100; guard++) {
        const r = await api.codeRange(target, meta.path, { offset, rev: meta.revision, as: "text", encoding: meta.encoding });
        text += r.text ?? "";
        if (r.nextOffset === null) break;
        offset = r.nextOffset;
      }
      if (alive) setState({ text });
    })().catch((err) => {
      if (!alive) return;
      const message = err instanceof Error ? err.message : "Lesen fehlgeschlagen";
      if (/geändert/.test(message)) onStale();
      setState({ error: message });
    });
    return () => {
      alive = false;
    };
  }, [target, meta.path, meta.revision]);
  return state;
}

/** Blob der Datei als Download anstoßen; die URL bleibt kurz bestehen, bis der Browser sie übernommen hat. */
export async function downloadFile(api: FilesApi, target: string, meta: FileMeta, name: string): Promise<void> {
  const url = await api.codeRawUrl(target, meta.path, meta.revision);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
