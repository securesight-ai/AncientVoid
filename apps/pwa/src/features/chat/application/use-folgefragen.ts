import { useEffect, useRef, useState } from "preact/hooks";
import type { ChatFolgefragen } from "@ancientvoid/contracts";
import { zusatzAnfordern } from "../domain/folgefragen-luecke.ts";

/**
 * Die Zusatzanfrage des Hubs (Plan Schritt 9): je Antwort höchstens eine, nur bei Lücke und ruhender
 * Sitzung. Die Ablaufsteuerung lebt hier in der `application/`, nicht in der Fläche (Regel N25).
 */
export function useZusatzFolgefragen(
  sitzungsId: string | null,
  ruht: boolean,
  luecke: boolean,
  antwortMerker: string,
  holen: (sitzungsId: string) => Promise<ChatFolgefragen>,
): readonly string[] {
  const [zusatz, setZusatz] = useState<readonly string[]>([]);
  const geholt = useRef(new Set<string>());
  useEffect(() => {
    if (!sitzungsId) return;
    const schluessel = `${sitzungsId}:${antwortMerker}`;
    if (!zusatzAnfordern({ ruht, luecke, bereitsGeholt: geholt.current.has(schluessel) })) return;
    geholt.current.add(schluessel);
    let gilt = true;
    void holen(sitzungsId).then(
      (meld) => { if (gilt) setZusatz(meld.folgefragen); },
      () => { if (gilt) setZusatz([]); },
    );
    return () => { gilt = false; };
  }, [sitzungsId, ruht, luecke, antwortMerker, holen]);
  return zusatz;
}
