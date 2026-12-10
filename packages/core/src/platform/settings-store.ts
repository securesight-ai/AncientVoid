import type { InferenceModelView, TtsSettingsView } from "@ancientvoid/contracts";
import { TTS_TIMEOUT_MS } from "@ancientvoid/contracts";

/**
 * EPIC-P106 T106.58: die Einstellungs-Tabelle war Gast in der Attachments-Ablage, gehört aber dem
 * Hub-Plattformkern — Schlüssel liegen in der `config`-Tabelle, Secrets sind nur schreibbar.
 */
/** Der Datenbankgriff der Einstellungen — `HubDatabase` (composition/db.ts) erfüllt ihn strukturell. */
export interface SettingsDb {
  prepare(sql: string): { get(...params: unknown[]): unknown; run(...params: unknown[]): unknown };
}

/** T7.10: hub settings in the `config` table. Secrets are write-only via the API. */
export class SettingsStore {
  private readonly db: SettingsDb;

  constructor(db: SettingsDb) {
    this.db = db;
  }

  get(key: string): string | null {
    const row = this.db.prepare("SELECT value FROM config WHERE key = ?").get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  set(key: string, value: string | null): void {
    if (value === null) this.db.prepare("DELETE FROM config WHERE key = ?").run(key);
    else this.db.prepare("INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
  }

  /** Gemini for OCR/description of attachments — only with a key. */
  gemini(): { apiKey: string; model: string } | undefined {
    const apiKey = this.get("gemini.apiKey");
    return apiKey ? { apiKey, model: this.get("gemini.model") ?? DEFAULT_GEMINI_MODEL } : undefined;
  }

  /** EPIC-P106 T106.58: die Modellnummer, die ohne eigene Angabe gilt. Die Fläche, die sie zeigt,
   *  ist ein Feature und darf den Kern-Default nicht importieren — sie fragt hier nach. */
  geminiModel(): string {
    return this.get("gemini.model") ?? DEFAULT_GEMINI_MODEL;
  }

  /** EPIC-P75 (ADR-0097): TTS-Ziel fürs Chat-Vorlesen — runtime änderbar im
   *  SettingsStore (eine Wahrheit, kein hub.config.json-Block). */
  ttsView(): TtsSettingsView {
    return {
      url: this.get("tts.url"),
      engine: this.get("tts.engine"),
      language: this.get("tts.language") === "en" ? "en" : "de",
      speed: storedNumber(this.get("tts.speed"), 1),
      timeoutMs: storedNumber(this.get("tts.timeoutMs"), TTS_TIMEOUT_MS),
    };
  }

  /** BUG-0258: manuell gebundenes Inferenz-Modell (OpenAI-kompatibel) —
   *  runtime änderbar, Schlüssel nur als Dateireferenz (ADR-0011). */
  inferenceModelView(): InferenceModelView {
    return {
      url: this.get("inference.model.url"),
      model: this.get("inference.model.id"),
      apiKeyFile: this.get("inference.model.keyFile"),
    };
  }
}


/** Numbers live as text in the config table — anything unparsable falls back. */
function storedNumber(raw: string | null, fallback: number): number {
  const n = raw === null ? NaN : Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export const DEFAULT_GEMINI_MODEL = "gemini-flash-latest";

