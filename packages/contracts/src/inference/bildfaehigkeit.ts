import type { InferenceFaehigkeiten } from "./tempo.ts";

/**
 * Bildfähigkeit eines Modells so, wie die Engine sie meldet (`GET /v1/models` →
 * `architecture.input_modalities`, PR #2047). Hub und Chat-Fläche lesen dieselbe Regel: ein Bild
 * wird nur dann verweigert, wenn die Engine das Modell ausdrücklich blind meldet. Was sie nicht
 * gemeldet hat, bleibt ungewiss und wird nicht geraten.
 */
export type BildFaehigkeit = "ja" | "nein" | "unbekannt";

/**
 * Modellsuche: die Engine meldet den nackten Namen (`qwen3.8-flash-next-iq3_s`), ein Harness nennt
 * ihn mit Provider-Vorsilbe (`strata/qwen3.8-flash-next-iq3_s`). Verglichen wird exakt und über die
 * letzte Silbe. Melden mehrere Engines denselben Namen unterschiedlich, gilt „unbekannt".
 */
export function bilderDesModells(faehigkeiten: InferenceFaehigkeiten | undefined, modell: string | undefined): BildFaehigkeit {
  if (!faehigkeiten || !modell) return "unbekannt";
  const schwanz = modell.slice(modell.lastIndexOf("/") + 1);
  const treffer = faehigkeiten.modelle.filter((m) => m.modell === modell || m.modell === schwanz || m.modell.endsWith(`/${schwanz}`));
  if (treffer.length === 0) return "unbekannt";
  const meldungen = new Set(treffer.map((m) => m.bilder));
  if (meldungen.size !== 1) return "unbekannt";
  const gemeldet = [...meldungen][0];
  if (gemeldet === true) return "ja";
  if (gemeldet === false) return "nein";
  return "unbekannt";
}

/** Sichtbarer Grund — ein Satz mit Grund und Ausweg, für Hub-Absage und Chat-Hinweis. */
export function blindenGrund(modell: string): string {
  return `Modell ${modell} sieht keine Bilder — die Engine meldet das so. Bitte ohne Anhang fragen oder ein sehendes Modell wählen.`;
}
