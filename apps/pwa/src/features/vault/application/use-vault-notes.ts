import { useEffect, useState } from "preact/hooks";
import type { VaultFile, VaultState } from "@ancientvoid/contracts";
import { useVaultFrame } from "./frame-context.ts";

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** Vault-Status, Notizliste und Anlegen: der Hub-Zugriff der Notizansicht. `onCreateError`
 * bekommt den Fehlertext, wenn das Anlegen scheitert (die Ansicht zeigt ihn im Editor-Banner). */
export function useVaultNotes(onCreateError: (text: string) => void) {
  const { api } = useVaultFrame();
  const [state, setState] = useState<VaultState | null>(null);
  const [loadError, setLoadError] = useState("");
  const [files, setFiles] = useState<VaultFile[] | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [picker, setPicker] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    api
      .state()
      .then((s) => {
        setState(s);
        setLoadError("");
        setPicker(!s.configured);
      })
      .catch((err: unknown) => setLoadError(message(err, "Vault-Status nicht erreichbar.")));
  }, [api]);

  const reloadFiles = () => {
    if (!state?.configured) return;
    api
      .files()
      .then((l) => {
        setFiles(l.files);
        setTruncated(l.truncated);
      })
      .catch((err: unknown) => setLoadError(message(err, "Vault-Liste nicht erreichbar.")));
  };
  useEffect(reloadFiles, [api, state?.configured, state?.root]);

  /** Neuer Root gewählt: Status übernehmen, alte Liste sofort weg, bis die neue steht. */
  const adoptState = (next: VaultState) => {
    setState(next);
    setPicker(false);
    setFiles(null);
  };

  /** Legt die Notiz an und meldet ihren Pfad an `onCreated`; bei Fehler geht der Text an `onCreateError`. */
  const create = async (name: string, onCreated: (path: string) => void): Promise<void> => {
    if (name === "" || creating) return;
    setCreating(true);
    try {
      const file = await api.create(name);
      setCreating(false);
      reloadFiles();
      onCreated(file.path);
    } catch (err) {
      setCreating(false);
      onCreateError(message(err, "Anlegen fehlgeschlagen."));
    }
  };

  return { state, loadError, files, truncated, picker, setPicker, creating, adoptState, create, reloadFiles };
}
