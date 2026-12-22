import { useEffect, useState } from "preact/hooks";
import type { NewSessionAdapter, NewSessionClient } from "./ports.ts";

/** Adapterliste eines fremden Ausführungsrechners; leer, solange `remote` falsch ist oder der Abruf scheitert. */
export function useRemoteAdapters(hub: Pick<NewSessionClient, "adapters">, remote: boolean): NewSessionAdapter[] {
  const [adapters, setAdapters] = useState<NewSessionAdapter[]>([]);
  useEffect(() => {
    if (!remote) return;
    hub.adapters().then(setAdapters).catch(() => setAdapters([]));
  }, [hub, remote]);
  return adapters;
}
