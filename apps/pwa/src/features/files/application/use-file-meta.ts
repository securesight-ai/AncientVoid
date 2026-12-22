import { useEffect, useState } from "preact/hooks";
import type { FileMeta } from "@ancientvoid/contracts";
import type { FilesApi } from "./ports.ts";

/** Metadaten einer Datei laden; `deps` lösen ein neues Laden aus, `onReset` läuft vorher, `onLoaded` mit dem Ergebnis. */
export function useFileMeta(api: FilesApi, target: string, path: string, deps: unknown[], onReset: () => void, onLoaded: (meta: FileMeta) => void) {
  const [meta, setMeta] = useState<FileMeta | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    setMeta(null);
    setError("");
    onReset();
    api
      .codeMeta(target, path)
      .then((m) => {
        if (!alive) return;
        setMeta(m);
        onLoaded(m);
      })
      .catch((err) => alive && setError(err instanceof Error ? err.message : "Datei nicht lesbar"));
    return () => {
      alive = false;
    };
  }, deps);
  return { meta, error, clear: () => setMeta(null) };
}
