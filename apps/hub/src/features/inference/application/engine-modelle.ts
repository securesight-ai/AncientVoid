import type { InferenceFaehigkeiten, InferenceModellFaehigkeit } from "@ancientvoid/contracts";
import { dienstSatz, dienstZustand, hostOf } from "../domain/modell-dienst.ts";
import { faehigkeitenAusModellListe } from "../domain/faehigkeiten.ts";

/**
 * Die Modell-Listen der konfigurierten Engines lesen (`GET {basis}/v1/models`).
 *
 * Der Tracker kennt die Engines schon (`{basis}/metrics`); hier wird dieselbe Basis nach den
 * Modellen befragt. Die Antwort wird kurze Zeit gemerkt: die Fähigkeiten ändern sich nur, wenn
 * ein Modell ein- oder ausgeladen wird, und die Fläche fragt bei jedem Öffnen.
 */
interface EngineQuelle {
  id: string;
  url: string;
  /** Datei mit dem Schlüssel; leer heißt: ohne Anmeldung. */
  apiKeyFile: string;
}

export interface EngineModelleDeps {
  engines: readonly EngineQuelle[];
  httpGet(url: string, init?: { headers?: Record<string, string> }): Promise<{ ok: boolean; status: number; text(): Promise<string> }>;
  readFile(path: string): Promise<string | null>;
  now(): number;
}

const FRIST_MS = 5 * 60_000;

/** Ein Satz in Alltagssprache — dieselbe Regel wie bei den Modell-Diensten sonst. */
function satz(quelle: EngineQuelle, zustand: Parameters<typeof dienstSatz>[3]): string {
  return dienstSatz("Engine", quelle.id === "" ? null : quelle.id, hostOf(quelle.url), zustand, "ohne Modell-Liste");
}

/** `{basis}/metrics` → `{basis}`; der Tracker fährt dieselbe Regel. */
function basis(url: string): string {
  return url.replace(/\/+$/, "").replace(/\/metrics$/, "");
}

export interface EngineModelle {
  ansicht(): Promise<InferenceFaehigkeiten>;
}

export function createEngineModelle(deps: EngineModelleDeps): EngineModelle {
  const engines = deps.engines;
  let letzte: InferenceFaehigkeiten | null = null;
  let als = 0;

  async function eine(quelle: EngineQuelle): Promise<{ modelle: InferenceModellFaehigkeit[]; satz?: string }> {
    try {
      const headers: Record<string, string> = { accept: "application/json" };
      if (quelle.apiKeyFile !== "") {
        const schluessel = ((await deps.readFile(quelle.apiKeyFile)) ?? "").split("\n")[0]?.trim() ?? "";
        if (schluessel !== "") headers.authorization = `Bearer ${schluessel}`;
      }
      const antwort = await deps.httpGet(`${basis(quelle.url)}/v1/models`, { headers });
      if (!antwort.ok) return { modelle: [], satz: satz(quelle, { art: "antwortet", status: antwort.status }) };
      return { modelle: faehigkeitenAusModellListe(quelle.id, JSON.parse(await antwort.text())) };
    } catch (err) {
      const zustand = dienstZustand(err);
      return { modelle: [], satz: zustand ? satz(quelle, zustand) : "die Engine hat die Modell-Liste nicht beantwortet" };
    }
  }

  return {
    async ansicht(): Promise<InferenceFaehigkeiten> {
      const jetzt = deps.now();
      if (letzte !== null && jetzt - als < FRIST_MS) return letzte;
      const ergebnisse = await Promise.all(engines.map((quelle) => eine(quelle)));
      letzte = {
        modelle: ergebnisse.flatMap((e) => e.modelle),
        fehler: engines.flatMap((quelle, i) => (ergebnisse[i]?.satz ? [{ engine: quelle.id, satz: ergebnisse[i]?.satz ?? "" }] : [])),
        erhobenUm: new Date(jetzt).toISOString(),
      };
      als = jetzt;
      return letzte;
    },
  };
}
