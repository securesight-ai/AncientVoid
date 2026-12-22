import { useState } from "preact/hooks";
import type { FileMeta } from "@ancientvoid/contracts";
import type { FilesApi } from "./ports.ts";
import { downloadFile } from "./use-file-loaders.ts";

/** Datei herunterladen; `busy` sperrt den Knopf, bis der Abruf durch ist (auch bei Fehler). */
export function useDownload(api: FilesApi, target: string, meta: FileMeta, name: string) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      await downloadFile(api, target, meta, name);
    } finally {
      setBusy(false);
    }
  };
  return { busy, download };
}
