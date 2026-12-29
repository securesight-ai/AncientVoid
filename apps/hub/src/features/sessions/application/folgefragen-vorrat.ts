import { letzteFrageUndAntwort } from "../domain/folgefragen-zeilen.ts";

/**
 * Plan Schritt 9: das Ergebnis der Zusatzanfrage gilt **je Antwort** — ein drittes Nachsehen fragt das
 * Hilfsmodell nicht ein drittes Mal. Der Vorrat ist eine Instanz aus der Composition, kein
 * Modulspeicher: die Fläche und Module halten keinen eigenen Zustand (Regel N22).
 */
const HOECHSTENS_MERKEN = 200;

export interface ZusatzAnfrage {
  (frage: string, antwort: string): Promise<readonly string[]>;
}

export interface FolgefragenErgebnis {
  folgefragen: readonly string[];
  grund: string | null;
}

export class FolgefragenVorrat {
  private readonly gemerkt = new Map<string, readonly string[]>();
  private readonly anfrage: ZusatzAnfrage | undefined;

  constructor(anfrage: ZusatzAnfrage | undefined) {
    this.anfrage = anfrage;
  }

  async hole(
    sitzungsId: string,
    ereignisse: readonly { type: string; seq: number; payload: unknown }[],
  ): Promise<FolgefragenErgebnis> {
    if (!this.anfrage) return { folgefragen: [], grund: "kein-hilfsmodell" };
    const paar = letzteFrageUndAntwort(ereignisse);
    if (!paar) return { folgefragen: [], grund: "keine-abgeschlossene-antwort" };
    const schluessel = `${sitzungsId}:${paar.antwortFolge}`;
    const schon = this.gemerkt.get(schluessel);
    if (schon) return { folgefragen: schon, grund: null };
    const texte = await this.anfrage(paar.frage, paar.antwort);
    if (this.gemerkt.size > HOECHSTENS_MERKEN) this.gemerkt.clear();
    this.gemerkt.set(schluessel, texte);
    return { folgefragen: texte, grund: texte.length ? null : "modell-nannte-nichts" };
  }
}
