import { useEffect, useState } from "preact/hooks";
import type { VaultBrowse, VaultState } from "@ancientvoid/contracts";
import { useVaultFrame } from "./frame-context.ts";

/** Serverseitiger Verzeichnis-Browser zur Root-Wahl (ADR-0063 §2): Ordnerliste, Wahl, Pfad-Eingabe. */
export function useVaultPicker(onDone: (state: VaultState) => void) {
  const { api } = useVaultFrame();
  const [browse, setBrowse] = useState<VaultBrowse | null>(null);
  const [path, setPath] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    api
      .browse(path ?? undefined)
      .then((b) => {
        setError("");
        setBrowse(b);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Ordnerliste nicht erreichbar."));
  }, [path, api]);

  const setRoot = async (root: string, mark: (on: boolean) => void) => {
    mark(true);
    try {
      const next = await api.setRoot(root);
      mark(false);
      onDone(next);
    } catch (err) {
      mark(false);
      setError(err instanceof Error ? err.message : "Ordner nicht wählbar.");
    }
  };

  /** Den gerade angezeigten Ordner als Root wählen. */
  const choose = async () => {
    if (!path || busy || applying) return;
    await setRoot(path, setBusy);
  };

  /** Einen eingetippten absoluten Pfad als Root übernehmen. */
  const applyPath = async (manualPath: string) => {
    const p = manualPath.trim();
    if (p === "" || busy || applying) return;
    await setRoot(p, setApplying);
  };

  return { browse, error, busy, applying, setPath, choose, applyPath };
}
