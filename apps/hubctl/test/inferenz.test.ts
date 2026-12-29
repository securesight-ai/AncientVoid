// EPIC-P131 T131.3: `hubctl inferenz sonde` — der feste Fragekatalog am Endpunkt, die eine Bewertung im Vertrag,
// nur lesend; jeder Ausgabe-Zweig mit Exit-Code (0 erreichbar, 3 nichts beantwortet, 2 Aufruf falsch).
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { SondeErgebnis, type SondeHolen } from "@ancientvoid/contracts";
import { inferenzCommand } from "../src/inferenz.ts";

process.env.AV_LANG = "de";

type Gesehen = { url: string; accept: string };
let gesehene: Gesehen[] = [];
let antworten: Record<string, { status: number | null; text?: string }> = {};
let geleseneDateien: string[] = [];

const HALOGEN_PROM = "# TYPE llamacpp:tokens_predicted_total counter\nllamacpp:tokens_predicted_total 500\n# TYPE halogen:requests_total counter\nhalogen:requests_total 40\n";

const hol: SondeHolen = async (url, accept) => {
  gesehene.push({ url, accept });
  const pfad = new URL(url).pathname;
  const a = antworten[pfad];
  if (!a || a.status === null) return { status: null, text: "" };
  return { status: a.status, text: a.text ?? "" };
};

async function run(...args: string[]): Promise<{ code: number; out: string; err: string }> {
  gesehene = [];
  const out = new PassThrough();
  const err = new PassThrough();
  const texts = ["", ""];
  out.on("data", (c: Buffer) => (texts[0] += c.toString()));
  err.on("data", (c: Buffer) => (texts[1] += c.toString()));
  const code = await inferenzCommand(args, {
    out, err, env: {}, hol,
    readKey: async (file) => {
      geleseneDateien.push(file);
      return "schluessel-wert\n";
    },
  });
  return { code, out: texts[0]!, err: texts[1]! };
}

const HALOGEN = { "/metrics": { status: 200, text: HALOGEN_PROM }, "/health": { status: 200, text: JSON.stringify({ model: "Qwen3.8", queued: 1 }) }, "/cache": { status: 404, text: "" }, "/v1/models": { status: 200, text: JSON.stringify({ data: [{ id: "halogen-qwen3.8" }] }) } };

afterEach(() => {
  antworten = {};
  geleseneDateien = [];
});

describe("hubctl inferenz sonde (EPIC-P131 T131.3)", () => {
  it("ohne Unterbefehl oder ohne --url: Aufruf falsch (2), Hinweis auf stderr, kein Abruf", async () => {
    const a = await run();
    expect(a.code).toBe(2);
    expect(a.err).toContain("hubctl inferenz sonde --url");
    const b = await run("sonde");
    expect(b.code).toBe(2);
    const c = await run("sonde", "--url");
    expect(c.code).toBe(2);
    expect(gesehene).toEqual([]);
  });

  it("Halogen-Endpunkt: vier lesende Fragen, Fähigkeiten und Hinweise, Exit 0 — usage_strom wird nie angefragt", async () => {
    antworten = HALOGEN;
    const r = await run("sonde", "--url", "http://halo/metrics");
    expect(r.code).toBe(0);
    expect(gesehene.map((g) => g.url)).toEqual(["http://halo/metrics", "http://halo/health", "http://halo/cache", "http://halo/v1/models"]);
    expect(gesehene.some((g) => g.url.endsWith("/chat/completions"))).toBe(false);
    expect(r.out).toContain("metrics");
    expect(r.out).toContain("prometheus");
    expect(r.out).toContain("Zähler ja");
    expect(r.out).toContain("Einzel-Requests nein");
    expect(r.out).toContain("Modelle: halogen-qwen3.8");
    expect(r.out).toContain("usage_strom");
    expect(r.out).not.toContain("55.5");
  });

  it("--json: sprachneutrales, vertragsgültiges Ergebnis", async () => {
    antworten = HALOGEN;
    const r = await run("sonde", "--url", "http://halo", "--json");
    expect(r.code).toBe(0);
    const ergebnis = SondeErgebnis.parse(JSON.parse(r.out));
    expect(ergebnis.roh).toHaveLength(5);
    expect(ergebnis.faehigkeiten.features.totals).toBe(true);
    expect(ergebnis.roh[0]?.felder).toContain("halogen:requests_total");
  });

  it("Endpunkt antwortet nirgends: Exit 3, Satz auf stderr", async () => {
    const r = await run("sonde", "--url", "http://tot");
    expect(r.code).toBe(3);
    expect(r.err).toContain("nicht erreichbar");
    expect(r.out).toContain("keine Antwort");
  });

  it("--schluessel-datei: der Schlüssel wird aus der Datei gelesen, nie gedruckt, und als Bearer an jede Frage gesendet", async () => {
    antworten = HALOGEN;
    const koepfe: Record<string, string>[] = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      koepfe.push((init?.headers ?? {}) as Record<string, string>);
      const pfad = new URL(String(input)).pathname;
      const a = antworten[pfad];
      if (!a || a.status === null) throw new TypeError("fetch failed");
      return new Response(a.text ?? "", { status: a.status });
    };
    const out = new PassThrough();
    const err = new PassThrough();
    const texts = ["", ""];
    out.on("data", (c: Buffer) => (texts[0] += c.toString()));
    err.on("data", (c: Buffer) => (texts[1] += c.toString()));
    const code = await inferenzCommand(["sonde", "--url", "http://halo", "--schluessel-datei", "~/.config/ancientvoid/halo.key"], {
      out, err, env: { HOME: "/home/test" }, fetch: fakeFetch,
      readKey: async (file) => {
        geleseneDateien.push(file);
        return "schluessel-wert\n";
      },
    });
    expect(code).toBe(0);
    expect(geleseneDateien, "~ wird mit HOME expandiert").toEqual(["/home/test/.config/ancientvoid/halo.key"]);
    expect(koepfe).toHaveLength(4);
    expect(koepfe.every((k) => k.authorization === "Bearer schluessel-wert")).toBe(true);
    expect(texts[0]).not.toContain("schluessel-wert");
    expect(texts[1]).not.toContain("schluessel-wert");
  });
});
