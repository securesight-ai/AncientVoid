import type { ChatQuellen } from "@ancientvoid/contracts";

/**
 * Quellen einer Antwort (Plan Punkt 3): geholt **erst wenn die Fläche aufklappt**, gemerkt für genau
 * diese Antwort. Ein drittes Aufklappen derselben Antwort erzeugt keine dritte Anfrage — die Abfrage
 * ist schwerer als die Antwortzeile, und der Plan verlangt, dass sie nicht vorab läuft.
 */
export interface Quellstand {
  quelle: ChatQuellen | null;
  laedt: boolean;
  fehler: string | null;
}

export interface QuellVorrat {
  stand(): Quellstand;
  /** Zählt die echten Anfragen — der Nachweis, dass nichts vorab läuft. */
  anfragen(): number;
  lade(sitzungsId: string, von: number, bis: number): Promise<void>;
}

export function createQuellvorrat(
  holen: (sitzungsId: string, von: number, bis: number) => Promise<ChatQuellen>,
): QuellVorrat {
  const merke = new Map<string, ChatQuellen>();
  let stand: Quellstand = { quelle: null, laedt: false, fehler: null };
  let geschaht = 0;
  return {
    stand: () => stand,
    anfragen: () => geschaht,
    async lade(sitzungsId, von, bis) {
      const schluessel = `${sitzungsId}:${von}:${bis}`;
      const gemerkt = merke.get(schluessel);
      if (gemerkt) {
        stand = { quelle: gemerkt, laedt: false, fehler: null };
        return;
      }
      stand = { quelle: null, laedt: true, fehler: null };
      geschaht += 1;
      try {
        const gemessen = await holen(sitzungsId, von, bis);
        merke.set(schluessel, gemessen);
        stand = { quelle: gemessen, laedt: false, fehler: null };
      } catch (err) {
        stand = { quelle: null, laedt: false, fehler: err instanceof Error ? err.message : "Quellen nicht abrufbar" };
      }
    },
  };
}
