import { z } from "zod";
import { InferenceFeatures } from "./tempo.ts";

/**
 * EPIC-P131 T131.3 (ADR-0184): Die Sonde — **ein** fester Fragekatalog an jeden Inferenz-Endpunkt
 * und **eine** Bewertung. Wer fragt, ist egal: der Adapter im Hub für direkt erreichbare Engines, der
 * Pool auf dem Evo für Loopback-Engines, `hubctl inferenz sonde` für den Menschen vor dem Adapterbau.
 * Gespeichert wird nie die Rohantwort, nur Status, Größe und Form (K5, keine Prompts, kein Rohdump).
 *
 * Regelhaus: eine unbekannte oder leere Antwort ist eine Fähigkeit `false` und ein Hinweis mit dem
 * Namen der Frage — geworfen wird nicht, geraten nie (K9, ADR-0023).
 */

/** Die Fragen, immer dieselben, in dieser Reihenfolge. */
export const SONDE_FRAGEN = ["metrics", "health", "cache", "models", "usage_strom"] as const;
export type SondeFrage = (typeof SONDE_FRAGEN)[number];

/**
 * `lesen` ist ein reiner GET. `anfrage` braucht eine Ein-Token-Anfrage an die Engine — sie kostet
 * Rechenzeit und wird nur gestellt, wo sie ohnehin anfällt: der Pool beim Bereitwerden eines Modells.
 */
export const SONDE_PFADE: Readonly<Record<SondeFrage, { readonly pfad: string; readonly accept: string; readonly art: "lesen" | "anfrage" }>> = {
  metrics: { pfad: "/metrics", accept: "text/plain; version=0.0.4", art: "lesen" },
  health: { pfad: "/health", accept: "application/json", art: "lesen" },
  cache: { pfad: "/cache", accept: "application/json", art: "lesen" },
  models: { pfad: "/v1/models", accept: "application/json", art: "lesen" },
  usage_strom: { pfad: "/v1/chat/completions", accept: "application/json", art: "anfrage" },
};

export const SondeForm = z.enum(["prometheus", "json", "text", "leer", "fehlt"]);
export type SondeForm = z.infer<typeof SondeForm>;

/** Die Rohform einer Antwort — nicht die Antwort. K5: Feldliste und Texte sind gekappt. */
export const SondeRoh = z.object({
  frage: z.enum(SONDE_FRAGEN),
  /** HTTP-Status; `null` heißt: keine Verbindung, keine Antwort. */
  status: z.number().int().nullable(),
  bytes: z.number().int().min(0).nullable(),
  form: SondeForm,
  /** Oberste Schlüssel (JSON) bzw. Zählerfamilien (Prometheus), gekappt. */
  felder: z.array(z.string().max(64)).max(40),
  /** Ein Satz zur Einordnung: Modellname, Fehlerzeile, „nicht gefragt“. */
  detail: z.string().max(200).nullable(),
});
export type SondeRoh = z.infer<typeof SondeRoh>;

export const SondeFaehigkeiten = z.object({
  features: InferenceFeatures,
  hinweise: z.array(z.string().max(200)).max(8),
});
export type SondeFaehigkeiten = z.infer<typeof SondeFaehigkeiten>;

export const SondeErgebnis = z.object({
  roh: z.array(SondeRoh).max(SONDE_FRAGEN.length),
  faehigkeiten: SondeFaehigkeiten,
});
export type SondeErgebnis = z.infer<typeof SondeErgebnis>;

/** Ein Abruf: HTTP, Frist und Schlüssel kommen von außen; eine fehlende Antwort ist `status: null`. */
export type SondeHolen = (url: string, accept: string) => Promise<{ status: number | null; text: string }>;

const FELDER_LIMIT = 40;
const HINWEIS_LIMIT = 8;

/** Basistadresse ohne Schluss-Schrägstrich und ohne `/metrics`, damit die Pfade daneben liegen. */
export function sondeBasis(url: string): string {
  return url.trim().replace(/\/+$/, "").replace(/\/metrics$/, "");
}

export function sondeForm(status: number | null, text: string): SondeForm {
  if (status == null) return "fehlt";
  if (text.trim() === "") return "leer";
  const anfang = text.trimStart();
  if (anfang.startsWith("{") || anfang.startsWith("[")) {
    try {
      JSON.parse(text);
      return "json";
    } catch {
      // kein JSON: dann sagt die Form „text“, nicht ein kaputzes „json“
    }
  }
  // Prometheus-Exposition: `# TYPE name counter` oder `name{label="x"} 12` am Zeilenanfang.
  if (/^# (TYPE|HELP|UNIT) [a-zA-Z_:][\w:]*\b/m.test(text) || /^[a-zA-Z_:][\w:]*(\{[^}\n]*\})? \S+$/m.test(text)) return "prometheus";
  return "text";
}

/** Oberste Schlüssel bzw. Zählerfamilien — gekappt, gefiltert, nie der Inhalt. */
export function sondeFelder(form: SondeForm, text: string): string[] {
  if (form === "json") {
    let roh: unknown;
    try {
      roh = JSON.parse(text);
    } catch {
      return [];
    }
    const oben = typeof roh === "object" && roh !== null ? (roh as Record<string, unknown>) : {};
    // OpenAI-Listen tragen ihre Felder im ersten `data`-Eintrag.
    const erste = Array.isArray(oben.data) ? ersteDaten(oben.data) : null;
    return [...new Set([...Object.keys(oben), ...Object.keys(erste ?? {})])].slice(0, FELDER_LIMIT);
  }
  if (form === "prometheus") {
    const familien = new Set<string>();
    for (const zeile of text.split("\n")) {
      const m = /^(?:# TYPE )?([a-zA-Z_:][\w:]*)(?:\{[^}]*\})? /.exec(zeile.trim());
      if (m?.[1]) familien.add(m[1]);
      if (familien.size >= FELDER_LIMIT) break;
    }
    return [...familien];
  }
  return [];
}
function ersteDaten(data: unknown[]): Record<string, unknown> | null {
  const erste = data[0];
  return typeof erste === "object" && erste !== null ? (erste as Record<string, unknown>) : null;
}

/**
 * Stellt die lesenden Fragen an einen Endpunkt und fasst die Antworten in der Rohform zusammen.
 * `usage_strom` wird **nicht** gestellt — sie braucht eine Anfrage an die Engine und fällt beim
 * Bereitwerden eines Modells an (`prove()` des Pools); hier heißt sie ausdrücklich „nicht gefragt“.
 */
export async function sondiere(hol: SondeHolen, url: string, fragen: readonly SondeFrage[] = SONDE_FRAGEN): Promise<SondeRoh[]> {
  const basis = sondeBasis(url);
  const roh: SondeRoh[] = [];
  for (const frage of fragen) {
    const { pfad, accept, art } = SONDE_PFADE[frage];
    if (art === "anfrage") {
      roh.push({ frage, status: null, bytes: null, form: "fehlt", felder: [], detail: "nicht gefragt — braucht eine Anfrage an die Engine" });
      continue;
    }
    const antwort = await hol(basis + pfad, accept).then(
      (r) => r,
      () => null,
    );
    const status = antwort?.status ?? null;
    const text = antwort?.text ?? "";
    const form = sondeForm(status, text);
    roh.push({ frage, status, bytes: text.length ? new TextEncoder().encode(text).length : 0, form, felder: sondeFelder(form, text), detail: form === "json" ? sondeDetail(frage, text) : null });
  }
  return roh;
}

/** Ein Satz aus der Antwort, wo einer drinsteht: Modellname aus `/v1/models`, sonst nichts. */
function sondeDetail(frage: SondeFrage, text: string): string | null {
  if (frage !== "models") return null;
  try {
    const roh = JSON.parse(text) as { data?: Array<{ id?: unknown }> };
    const ids = (roh.data ?? []).map((d) => (typeof d.id === "string" ? d.id : null)).filter((v): v is string => v != null);
    return ids.length ? `Modelle: ${ids.slice(0, 4).join(", ")}${ids.length > 4 ? ` (+${ids.length - 4})` : ""}`.slice(0, 200) : "Modellliste ohne Einträge";
  } catch {
    return null;
  }
}

const KEINE: InferenceFeatures = { perRequest: false, hardware: false, history: false, totals: false };

/**
 * Die einzige Bewertung. Rein, wirft nie: fehlt eine Frage in der Rohform, gilt sie als nicht beantwortet.
 */
export function bewerte(roh: readonly SondeRoh[]): SondeFaehigkeiten {
  const hinweise: string[] = [];
  const f: InferenceFeatures = { ...KEINE };
  const frage = (name: SondeFrage): SondeRoh | undefined => roh.find((r) => r?.frage === name);
  const namen = (r: SondeRoh | undefined): string => (r?.status == null ? "keine Antwort" : `HTTP ${r.status}`);

  const metrics = frage("metrics");
  if (metrics?.form === "prometheus") {
    f.totals = true;
    hinweise.push("metrics: Prometheus-Exposition — Zähler und Raten, keine Einzel-Requests");
  } else if (metrics?.form === "json") {
    const felder = new Set(metrics.felder);
    f.perRequest = felder.has("requests");
    f.hardware = felder.has("hardware");
    f.history = felder.has("history");
    f.totals = felder.has("totals") || felder.has("live");
    hinweise.push(`metrics: JSON — ${[...felder].slice(0, 6).join(", ") || "ohne bekannte Felder"}`);
  } else {
    hinweise.push(`metrics: keine Metrik (${metrics?.form === "text" ? `unbekannte Form text, ${namen(metrics)}` : namen(metrics)})`);
  }

  const health = frage("health");
  hinweise.push(health?.form === "json" ? `health: ${health.felder.slice(0, 6).join(", ") || "JSON ohne Felder"}` : `health: nicht gemeldet (${namen(health)})`);

  const cache = frage("cache");
  hinweise.push(cache?.form === "json" ? "cache: Cache-Werte möglich" : `cache: nicht gemeldet (${namen(cache)})`);

  const models = frage("models");
  if (models?.form === "json") {
    hinweise.push(`models: erreichbar — ${models.detail ?? "Modellliste"}`);
  } else if (models?.detail?.startsWith("nicht geladen")) {
    // Die Tafel eines Pools kennt den Unterschied: im Katalog, aber kein Prozess (EPIC-P131).
    hinweise.push(`models: ${models.detail}`);
  } else {
    hinweise.push(`models: nicht erreichbar (${namen(models)})`);
  }

  const usage = frage("usage_strom");
  if (usage?.form === "json" && usage.felder.includes("usage")) hinweise.push("usage_strom: Engine meldet usage im Strom — Tempo heißt „tok/s“");
  else if (usage?.status != null) hinweise.push("usage_strom: Anfrage beantwortet, aber ohne usage — Tempo heißt „Stücke/s“");
  else hinweise.push(`usage_strom: ${usage?.detail ?? "nicht gefragt"} — Tempo-Einheit offen`);

  return { features: f, hinweise: [...new Set(hinweise)].slice(0, HINWEIS_LIMIT) };
}
