import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  SONDE_FRAGEN,
  SONDE_PFADE,
  SondeErgebnis,
  bewerte,
  sondiere,
  sondeBasis,
  sondeForm,
  type SondeRoh,
} from "../../src/index.ts";

/**
 * EPIC-P131 T131.3 (ADR-0184, AC-P131-19): Die Sonde — ein Fragekatalog, eine Bewertung. Vier
 * aufgenommene Rohformen (Halogen, llama.cpp, Loom `/v1/status`, leere Antwort) und die Regel:
 * unbekannt oder leer heißt `false` mit Hinweis und dem Namen der Frage — geworfen wird nie.
 */

const HALOGEN_PROM = `# TYPE llamacpp:prompt_tokens_total counter
llamacpp:prompt_tokens_total 1000
# TYPE llamacpp:tokens_predicted_total counter
llamacpp:tokens_predicted_total 500
# TYPE llamacpp:predicted_tokens_seconds gauge
llamacpp:predicted_tokens_seconds 55.5
# TYPE halogen:requests_total counter
halogen:requests_total 40
# TYPE halogen:engine_up gauge
halogen:engine_up 1
`;
const LLAMACPP_PROM = `# TYPE llamacpp:prompt_tokens_total counter
llamacpp:prompt_tokens_total 1000
# TYPE llamacpp:tokens_predicted_total counter
llamacpp:tokens_predicted_total 500
# TYPE llamacpp:predicted_tokens_seconds gauge
llamacpp:predicted_tokens_seconds 55.5
`;
const STRATA_JSON = JSON.stringify({
  engine: { model: "Qwen3.8-Flash" },
  live: { state: "generating", tok_s: 49.6 },
  totals: { requests: 120 },
  hardware: { gpu_util: 0.87 },
  requests: [{ id: "r1", output_tokens: 414 }],
  history: { tok_s: [40, 42] },
});

/** Ein Attrappen-Endpunkt: Status je Pfad, Text je Pfad; `null` = keine Verbindung. */
function endpunkt(antworten: Record<string, { status: number | null; text?: string }>) {
  const gesehene: { url: string; accept: string }[] = [];
  const hol = async (url: string, accept: string) => {
    gesehene.push({ url, accept });
    const pfad = new URL(url).pathname;
    const a = antworten[pfad];
    if (a === undefined || a.status === null) return { status: null, text: "" };
    return { status: a.status, text: a.text ?? "" };
  };
  return { hol, gesehene };
}

const FIXTURES = {
  halogen: endpunkt({ "/metrics": { status: 200, text: HALOGEN_PROM }, "/health": { status: 200, text: JSON.stringify({ model: "Qwen3.8", queued: 1, slots: 2 }) }, "/cache": { status: 200, text: JSON.stringify({ hit_rate: 0.8 }) }, "/v1/models": { status: 200, text: JSON.stringify({ object: "list", data: [{ id: "halogen-qwen3.8" }] }) } }),
  llamacpp: endpunkt({ "/metrics": { status: 200, text: LLAMACPP_PROM }, "/health": { status: 404, text: "" }, "/cache": { status: 404, text: "" }, "/v1/models": { status: 200, text: JSON.stringify({ data: [{ id: "qwen3-coder" }] }) } }),
  loom: endpunkt({ "/metrics": { status: 404, text: "" }, "/health": { status: 404, text: "" }, "/cache": { status: 404, text: "" }, "/v1/models": { status: 200, text: JSON.stringify({ object: "list", data: [{ id: "google/gemma-4-12B-it", loom: { registration: "ready" } }] }) } }),
  leer: endpunkt({ "/metrics": { status: null }, "/health": { status: null }, "/cache": { status: null }, "/v1/models": { status: null } }),
};

describe("Sonde: Fragekatalog (ADR-0184)", () => {
  it("stellt genau die lesenden Fragen mit den Pfaden und Accept-Köpfen des Katalogs — usage_strom nie", async () => {
    const e = FIXTURES.halogen;
    const roh = await sondiere(e.hol, "http://halo/metrics/");
    assert.deepEqual(
      e.gesehene.map((g) => g.url),
      ["http://halo/metrics", "http://halo/health", "http://halo/cache", "http://halo/v1/models"],
      "Basis ohne /metrics und ohne Schlussstrich, Pfade daneben",
    );
    assert.deepEqual(
      e.gesehene.map((g) => g.accept),
      SONDE_FRAGEN.filter((f) => SONDE_PFADE[f].art === "lesen").map((f) => SONDE_PFADE[f].accept),
    );
    assert.deepEqual(roh.map((r) => r.frage), [...SONDE_FRAGEN], "alle fünf Fragen in Katalog-Reihenfolge");
    assert.equal(roh[4]?.form, "fehlt");
    assert.match(roh[4]?.detail ?? "", /^nicht gefragt/, "die Anfrage-Frage wird ausdrücklich nicht gestellt");
    assert.equal(sondeBasis("http://x/"), "http://x");
    assert.equal(sondeBasis("http://x/metrics"), "http://x");
  });

  it("speichert nur Form, Größe und Feldnamen — nie den Inhalt (K5)", async () => {
    const roh = await sondiere(FIXTURES.halogen.hol, "http://halo/metrics");
    const prom = roh[0]!;
    assert.equal(prom.form, "prometheus");
    assert.deepEqual(prom.felder, ["llamacpp:prompt_tokens_total", "llamacpp:tokens_predicted_total", "llamacpp:predicted_tokens_seconds", "halogen:requests_total", "halogen:engine_up"]);
    assert.ok((prom.bytes ?? 0) > 0);
    assert.ok(!JSON.stringify(roh).includes("55.5"), "kein Messwert wandert in die Rohform");
    assert.ok(!JSON.stringify(roh).includes("Qwen3.8"), "kein Modellwert aus /health wandert in die Rohform");
    assert.equal(SondeErgebnis.safeParse({ roh, faehigkeiten: bewerte(roh) }).success, true, "Ergebnis ist vertragsgültig");
  });

  it("erkennt Formen ehrlich: JSON, Prometheus, Text, leer, fehlt", () => {
    assert.equal(sondeForm(200, STRATA_JSON), "json");
    assert.equal(sondeForm(200, HALOGEN_PROM), "prometheus");
    assert.equal(sondeForm(200, "<html>502 Bad Gateway</html>"), "text");
    assert.equal(sondeForm(200, "   \n"), "leer");
    assert.equal(sondeForm(null, ""), "fehlt");
    assert.equal(sondeForm(200, "{kaputt"), "text", "kaputtes JSON ist Text, kein kaputtes json");
  });
});

describe("Sonde: eine Bewertung an vier Rohformen (AC-P131-19)", () => {
  it("Halogen: Prometheus plus health und cache — Zähler ja, Einzel-Requests nein", async () => {
    const roh = await sondiere(FIXTURES.halogen.hol, "http://halo/metrics");
    const { features, hinweise } = bewerte(roh);
    assert.deepEqual(features, { perRequest: false, hardware: false, history: false, totals: true });
    assert.ok(hinweise.some((h) => h.startsWith("metrics:")), "jede Gruppe nennt ihre Frage");
    assert.ok(hinweise.some((h) => h.startsWith("health: model, queued, slots")), `health-Felder: ${hinweise.join(" | ")}`);
    assert.ok(hinweise.some((h) => h.startsWith("cache:")), `cache: ${hinweise.join(" | ")}`);
    assert.ok(hinweise.some((h) => h.includes("halogen-qwen3.8")), "Modellname aus /v1/models");
    assert.ok(hinweise.some((h) => h.startsWith("usage_strom:") && h.includes("offen")), "Tempo-Einheit bleibt offen, solange nicht gefragt");
    assert.ok(hinweise.length <= 8);
  });

  it("llama.cpp: nur Prometheus — health und cache als nicht gemeldet, mit Status", async () => {
    const { features, hinweise } = bewerte(await sondiere(FIXTURES.llamacpp.hol, "http://x/metrics"));
    assert.deepEqual(features, { perRequest: false, hardware: false, history: false, totals: true });
    assert.ok(hinweise.some((h) => /^health: nicht gemeldet \(HTTP 404\)$/.test(h)), hinweise.join(" | "));
    assert.ok(hinweise.some((h) => /^cache: nicht gemeldet \(HTTP 404\)$/.test(h)), hinweise.join(" | "));
  });

  it("Loom: keine Metrik, aber erreichbar — Stufe 3, alle Metrik-Fähigkeiten false, nichts erfunden", async () => {
    const roh = await sondiere(FIXTURES.loom.hol, "http://127.0.0.1:18341");
    const { features, hinweise } = bewerte(roh);
    assert.deepEqual(features, { perRequest: false, hardware: false, history: false, totals: false });
    assert.ok(hinweise.some((h) => /^metrics: keine Metrik \(HTTP 404\)$/.test(h)), hinweise.join(" | "));
    assert.ok(hinweise.some((h) => h.startsWith("models: erreichbar — Modelle: google/gemma-4-12B-it")), hinweise.join(" | "));
    assert.deepEqual(roh[3]?.felder, ["object", "data", "id", "loom"], "Felder der Liste und ihres ersten Eintrags, erste Ebene");
  });

  it("leere Antwort: alles false, nicht erreichbar, kein Absturz", async () => {
    const roh = await sondiere(FIXTURES.leer.hol, "http://tot");
    const { features, hinweise } = bewerte(roh);
    assert.deepEqual(features, { perRequest: false, hardware: false, history: false, totals: false });
    assert.ok(hinweise.some((h) => /^models: nicht erreichbar \(keine Antwort\)$/.test(h)), hinweise.join(" | "));
    assert.ok(hinweise.every((h) => /^[a-z_]+: /.test(h)), "jeder Hinweis trägt den Namen seiner Frage");
  });

  it("Tafel eines Pools: „nicht geladen“ ist nicht „nicht erreichbar“", async () => {
    const roh: SondeRoh[] = [
      { frage: "metrics", status: null, bytes: null, form: "fehlt", felder: [], detail: null },
      { frage: "health", status: null, bytes: null, form: "fehlt", felder: [], detail: null },
      { frage: "cache", status: null, bytes: null, form: "fehlt", felder: [], detail: null },
      { frage: "models", status: null, bytes: null, form: "fehlt", felder: [], detail: "nicht geladen — im Katalog, kein Prozess" },
      { frage: "usage_strom", status: null, bytes: null, form: "fehlt", felder: [], detail: "nicht gefragt" },
    ];
    const { features, hinweise } = bewerte(roh);
    assert.deepEqual(features, { perRequest: false, hardware: false, history: false, totals: false });
    assert.ok(hinweise.some((h) => h === "models: nicht geladen — im Katalog, kein Prozess"), hinweise.join(" | "));
    assert.ok(!hinweise.some((h) => /nicht erreichbar/.test(h)), hinweise.join(" | "));
  });

  it("Strata: JSON mit Einzel-Requests, Hardware und Takt — die Fähigkeiten kommen aus den Feldern", async () => {
    const e = endpunkt({ "/metrics": { status: 200, text: STRATA_JSON }, "/v1/models": { status: 200, text: JSON.stringify({ data: [{ id: "strata" }] }) } });
    const { features } = bewerte(await sondiere(e.hol, "http://strata/metrics"));
    assert.deepEqual(features, { perRequest: true, hardware: true, history: true, totals: true });
  });

  it("unbekannte Form ist false mit Hinweis — und bewerte wirft nie, auch bei lückenhafter Rohform", () => {
    const html = endpunkt({ "/metrics": { status: 200, text: "<html>502 Bad Gateway</html>" } });
    return sondiere(html.hol, "http://x").then((roh) => {
      const { features, hinweise } = bewerte(roh);
      assert.equal(features.totals, false);
      assert.ok(hinweise.some((h) => /^metrics: keine Metrik \(unbekannte Form text, HTTP 200\)$/.test(h)), hinweise.join(" | "));
    }).then(() => {
      assert.doesNotThrow(() => bewerte([]), "leere Rohform");
      assert.doesNotThrow(() => bewerte([{ frage: "health", status: 200, bytes: 1, form: "json", felder: [], detail: null } satisfies SondeRoh]), "nur eine Frage");
      assert.deepEqual(bewerte([]).features, { perRequest: false, hardware: false, history: false, totals: false });
      assert.ok(bewerte([]).hinweise.filter((h) => !h.startsWith("usage_strom:")).every((h) => /keine Antwort/.test(h)), "außer der nicht gestellten Frage heißt jede: keine Antwort");
    });
  });
});
