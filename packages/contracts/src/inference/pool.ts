import { z } from "zod";
import { SondeForm } from "./sonde.ts";
import { POOL_GRÜNDE, POOL_ZUSTÄNDE } from "./tempo.ts";

/**
 * EPIC-P131 T131.4 (ADR-0184): die **Tafel des Pools** — was `GET /status` am Pool-Socket liefert und die
 * Brücke als `GET /v1/status` (Liste) und `GET /v1/status/<id>` (Detail) weitergibt. Ein Vertrag für
 * Zustand (P118) und Werte (P131): ein Endpunkt, eine Form (AC-P131-14).
 *
 * Zwei Antworten, weil die Seite zweierlei im zwei-Sekunden-Takt braucht und der Rest seltener:
 * - **Liste** je Katalogmodell: Zustand, Grund, belegter Speicher, Live-Werte der Engine und die laufende
 *   Antwort — bei 12 voll belegten Modellen unter 6 KB (gemessen 4,9 KB mit langen IDs, Labels und
 *   ISO-Zeitstempeln; K5 gilt für Ereignisse, hier gilt die gemessene Grenze). Die Echtzeit-Rate rechnet der
 *   Pool aus 1-s-Deltas der Engine und schickt sie als Zahl.
 * - **Detail** je Modell: Zähler seit Start, Histogramme, KV-Pool, Rohform der Sonde und die letzten
 *   zwölf Antworten — unter 4 KB.
 *
 * Nicht gemeldet ist `null`, nie 0 (ADR-0023). Nur IDs, Labels und Zahlen — keine Pfade, Anschlüsse,
 * Prozess-IDs oder Kennungen (PM131-6).
 */

const ISO = z.string().max(40);
const ZAHL = z.number().nullable();

/** Live-Werte der Engine (`loom_serve_model_*`, Gauges) plus die Raten, die der Pool aus 1-s-Deltas rechnet. */
export const PoolLive = z.object({
  /** Laufende Antworten an diesem Modell (`active_requests`). */
  aktiv: z.number().int().nullable(),
  /** Phase der Engine, wie sie sie nennt (`idle`, `execute`, …). */
  phase: z.string().max(32).nullable(),
  /** Sekunden seit Beginn der ältesten laufenden Antwort. */
  alterAktivS: ZAHL,
  /** Wartende Anfragen (`queued_requests`). */
  wartende: z.number().int().nullable(),
  /** Echtzeit: Ausgabe-Token je Sekunde aus dem Delta der Engine; `null`, solange kein Delta da ist. */
  tempoTokS: ZAHL,
  /** Echtzeit aus dem Stromweg: Inhalt-Stücke je Sekunde seit dem ersten Stück der laufenden Antwort. */
  tempoStueckeS: ZAHL,
});

/** Die laufende Antwort aus dem Stromweg (Stromzähler). */
export const PoolLaufend = z.object({
  /** Sekunden seit Absenden an die Engine (nach dem Laden). */
  seitS: z.number().min(0),
  /** Sekunden zwischen Absenden und erstem nicht leeren Stück; `null`, solange nichts kam. */
  erstesNachS: ZAHL,
  /** Inhalt-Stücke bis jetzt. */
  stuecke: z.number().int().min(0),
});

/** Ein Eintrag der Liste — je Katalogmodell, auch wenn es nicht geladen ist. */
export const PoolModellKurz = z.object({
  /** Katalog-ID (z. B. `gemma-4-12b`), stabil — die Quelle im Hub heißt `evo:<id>`. */
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(80),
  zustand: z.enum(POOL_ZUSTÄNDE),
  grund: z.enum(POOL_GRÜNDE).nullable(),
  /** Seit wann (ISO) der Zustand gilt; `null` bei „verfügbar“ nach Dienststart. */
  seit: ISO.nullable(),
  /** Ende der letzten Antwort (ISO). */
  letzt: ISO.nullable(),
  giB: z.object({ belegt: ZAHL, plan: ZAHL }).nullable(),
  /** Kontextfenster des Modells laut Katalog (Token). */
  kontext: z.number().int().nullable(),
  live: PoolLive.nullable(),
  laufend: PoolLaufend.nullable(),
});
export type PoolModellKurz = z.infer<typeof PoolModellKurz>;

/** Zähler der Engine seit ihrem Start, gekürzt auf das, was die Seite zeigt. */
export const PoolZaehler = z.object({
  anfragen: z.number().int().nullable(),
  abgeschlossen: z.number().int().nullable(),
  abgelehnt: z.number().int().nullable(),
  fehlgeschlagen: z.number().int().nullable(),
  eingabeToken: z.number().int().nullable(),
  ausgabeToken: z.number().int().nullable(),
});

export const PoolHistogramm = z.object({ anzahl: z.number().int().nullable(), summeS: ZAHL });

/** KV-Pool aus den Beobachtungen der Engine. */
export const PoolKv = z.object({ residentToken: z.number().int().nullable(), kapazitaetToken: z.number().int().nullable() });

/** Rohform der Sonde, auf die Frage gekürzt, die sie beantwortet — nie eine Rohantwort. */
export const PoolSondeKurz = z.object({
  metrics: z.object({ status: z.number().int().nullable(), form: SondeForm }).nullable(),
  health: z.object({ status: z.number().int().nullable(), form: SondeForm }).nullable(),
  /** Hat die Engine auf die Ein-Token-Strom-Anfrage `usage` gemeldet? `nicht_gefragt`, bis `prove()` lief. */
  usageStrom: z.enum(["ja", "nein", "nicht_gefragt"]),
});

/** Eine abgeschlossene Antwort aus dem Stromweg — gekürzt wie `InferenceRequestRow`, keine Inhalte. */
export const PoolAntwort = z.object({
  id: z.string().min(1).max(40),
  /** Ende der Antwort (ISO). */
  at: ISO,
  dauerS: z.number().min(0),
  erstesNachS: ZAHL,
  stuecke: z.number().int().min(0),
  eingabeToken: z.number().int().nullable(),
  ausgabeToken: z.number().int().nullable(),
  /** `finish_reason` der Engine oder `abgebrochen`, `stopp`, `fehler` aus dem Pool. */
  finish: z.string().max(32).nullable(),
});

/** Das Detail eines Modells: der Listeneintrag samt Zählern, Verteilungen, Sonde und den letzten Antworten. */
export const PoolModell = PoolModellKurz.extend({
  zaehler: PoolZaehler.nullable(),
  histogramm: z.object({ erstesS: PoolHistogramm, dauerS: PoolHistogramm }).nullable(),
  kv: PoolKv.nullable(),
  sonde: PoolSondeKurz,
  /** Der Satz der Engine bei „gesperrt“, gekürzt auf 200 Zeichen (PM118-2) — nie ein Pfad. */
  wortlaut: z.string().max(200).nullable(),
  antworten: z.array(PoolAntwort).max(12),
});
export type PoolModell = z.infer<typeof PoolModell>;

/** Antwort von `GET /status` (Pool-Socket) und `GET /v1/status` (Brücke): die Liste aller Katalogmodelle. */
export const InferencePoolStatus = z.object({
  /** Tafelstand im Pool (ISO). */
  erzeugt: ISO,
  /** Alter der Tafel beim Ausliefern; der Pool meldet 0, die Brücke ihr Alter aus dem Zwischenspeicher. */
  alterS: z.number().min(0).nullable(),
  modelle: z.array(PoolModellKurz).max(12),
});
export type InferencePoolStatus = z.infer<typeof InferencePoolStatus>;

/** Antwort von `GET /v1/status/<id>` (Brücke): ein Modell mit Detail. */
export const InferencePoolModellDetail = z.object({
  erzeugt: ISO,
  alterS: z.number().min(0).nullable(),
  modell: PoolModell,
});
export type InferencePoolModellDetail = z.infer<typeof InferencePoolModellDetail>;

/** Obergrenzen, gemessen im Contracttest — die Brücke hält sie ein, der Test hält sie fest. */
export const POOL_GRENZEN = { listeBytes: 6_144, detailBytes: 4_096, modelle: 12, antworten: 12 } as const;
