import { useEffect, useState } from "preact/hooks";
import { type BildFaehigkeit, type InferenceFaehigkeiten, bilderDesModells } from "@ancientvoid/contracts";

/**
 * Bildfähigkeit des gerade gewählten Modells (Plan Schritt 7). Die Meldung holt der Hub von der
 * Engine (PR #2047); die Ablaufsteuerung lebt hier in der `application/` und nicht in der Fläche.
 * Ohne Modell oder ohne erreichbare Messung bleibt die Meldung ungewiss — ungewiss verbietet nichts.
 */
export function useBildfaehigkeit(
  faehigkeiten: () => Promise<InferenceFaehigkeiten>,
  modell: string | null,
): BildFaehigkeit {
  const [meldung, setMeldung] = useState<BildFaehigkeit>("unbekannt");
  useEffect(() => {
    if (!modell) {
      setMeldung("unbekannt");
      return;
    }
    let gilt = true;
    void faehigkeiten().then(
      (gemessen) => { if (gilt) setMeldung(bilderDesModells(gemessen, modell)); },
      () => { if (gilt) setMeldung("unbekannt"); },
    );
    return () => { gilt = false; };
  }, [faehigkeiten, modell]);
  return meldung;
}
