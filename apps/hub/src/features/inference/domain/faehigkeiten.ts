/**
 * Was eine laufende Engine über ihre Modelle meldet (Plan „Engine fragen", ADR-0158/0125).
 *
 * Gemessen am laufenden Strata (`GET /v1/models`, 29.12.2026): ein Modell mit
 * `architecture.input_modalities: ["text","image"]` und `context_length`. Nur was dasteht wird
 * übernommen; fehlt ein Feld bleibt es `null` — ob ein Modell Bilder sieht, entscheidet die
 * Engine, nicht eine Liste, die jemand getippt hat.
 */
import type { InferenceModellFaehigkeit as EngineModellFaehigkeit } from "@ancientvoid/contracts";

interface ModellZeile {
  id?: unknown;
  context_length?: unknown;
  max_model_len?: unknown;
  architecture?: { input_modalities?: unknown };
}

function fenster(zeile: ModellZeile): number | null {
  for (const wert of [zeile.context_length, zeile.max_model_len]) {
    if (typeof wert === "number" && Number.isFinite(wert) && wert > 0) return wert;
  }
  return null;
}

function bilder(zeile: ModellZeile): boolean | null {
  const arten = zeile.architecture?.input_modalities;
  if (!Array.isArray(arten)) return null;
  return arten.includes("image");
}

/** Die Modell-Liste einer Engine in Fähigkeiten übersetzen — unbekannte Zeilen fallen weg. */
export function faehigkeitenAusModellListe(engine: string, payload: unknown): EngineModellFaehigkeit[] {
  const daten = (payload as { data?: unknown } | null | undefined)?.data;
  if (!Array.isArray(daten)) return [];
  const out: EngineModellFaehigkeit[] = [];
  for (const roh of daten) {
    const zeile = roh as ModellZeile;
    if (typeof zeile?.id !== "string" || zeile.id === "") continue;
    out.push({ engine, modell: zeile.id, kontextFenster: fenster(zeile), bilder: bilder(zeile) });
  }
  return out;
}
