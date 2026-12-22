import { useEffect, useState } from "preact/hooks";
import type { LoopInfo } from "@ancientvoid/contracts";
import type { LoopsClient } from "./ports.ts";

/** Alle Loops des Hubs; `reload` zählt hoch, wenn sich die Linien geändert haben. Ältere Hubs kennen die
 * Route nicht: dann ist die Liste leer und die Zeile fehlt schlicht. `null`, solange sie lädt. */
export function useLoopList(api: Pick<LoopsClient, "loops">, reload: number): LoopInfo[] | null {
  const [loops, setLoops] = useState<LoopInfo[] | null>(null);
  useEffect(() => {
    let live = true;
    api
      .loops()
      .then((l) => live && setLoops(l))
      .catch(() => live && setLoops([]));
    return () => {
      live = false;
    };
  }, [api, reload]);
  return loops;
}

/** Die Angaben eines Loops (Fähigkeiten) für das Panel; `null`, bis sie da sind oder wenn es ihn nicht gibt. */
export function useLoopInfo(client: Pick<LoopsClient, "loops">, loopId: string): LoopInfo | null {
  const [info, setInfo] = useState<LoopInfo | null>(null);
  useEffect(() => {
    let live = true;
    client
      .loops()
      .then((all) => live && setInfo(all.find((l) => l.id === loopId) ?? null))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [client, loopId]);
  return info;
}
