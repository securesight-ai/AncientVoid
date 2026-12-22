import { useMemo } from "preact/hooks";
import { useVaultFrame } from "./frame-context.ts";
import type { VaultClient } from "./ports.ts";

/** Die Hub-Aufrufe des Vault für die Präsentation: sie ruft diese Funktionen, den HTTP-Client
 * des Frames fasst sie nicht an (N25). Stabil je Frame. */
export function useVaultActions(): VaultClient {
  const { api } = useVaultFrame();
  return useMemo<VaultClient>(
    () => ({
      state: () => api.state(),
      browse: (path) => api.browse(path),
      setRoot: (path) => api.setRoot(path),
      files: () => api.files(),
      create: (name) => api.create(name),
      read: (path) => api.read(path),
      save: (path, text, rev) => api.save(path, text, rev),
      fileMeta: (path) => api.fileMeta(path),
    }),
    [api],
  );
}
