import { useEffect, useRef, useState } from "preact/hooks";
import type { ChatFolgefragen } from "@ancientvoid/contracts";
import { zusatzAnfordern } from "../domain/folgefragen-luecke.ts";

const KEINE: readonly string[] = [];

/**
 * Die Zusatzanfrage des Hubs (Plan Schritt 9): je Antwort höchstens eine, nur bei Lücke und ruhender
 * Sitzung. Die Ablaufsteuerung lebt hier in der `application/`, nicht in der Fläche (Regel N25).
 * Das Ergebnis gilt nur für die Antwort, zu der gefragt wurde — sonst stünden die Fragen von vorhin unter der nächsten.
 */
export function useZusatzFolgefragen(
  sitzungsId: string | null,
  ruht: boolean,
  luecke: boolean,
  antwortMerker: string,
  holen: (sitzungsId: string) => Promise<ChatFolgefragen>,
): readonly string[] {
  const [zusatz, setZusatz] = useState<{ schluessel: string; fragen: readonly string[] } | null>(null);
  const geholt = useRef(new Set<string>());
  const schluessel = `${sitzungsId ?? ""}:${antwortMerker}`;
  useEffect(() => {
    if (!sitzungsId) return;
    if (!zusatzAnfordern({ ruht, luecke, bereitsGeholt: geholt.current.has(schluessel) })) return;
    geholt.current.add(schluessel);
    void holen(sitzungsId).then(
      (meld) => setZusatz({ schluessel, fragen: meld.folgefragen }),
      () => undefined,
    );
  }, [sitzungsId, ruht, luecke, schluessel, holen]);
  return luecke && zusatz?.schluessel === schluessel ? zusatz.fragen : KEINE;
}
