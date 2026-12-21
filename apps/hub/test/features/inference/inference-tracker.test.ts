import assert from "node:assert/strict";
import { it } from "vitest";
import { InferenceSnapshot as SnapshotSchema, InferenceSourceList as SourceListSchema } from "@ancientvoid/contracts";
import { createInferenceTracker } from "../../../src/features/inference/application/tracker.ts";
import { strataBody, llm1, llm2, attrappen } from "./inference.support.ts";

it("Tracker: Accept-Kopf passt zur Quelle (Strata liefert sonst Prometheus-Text)", async () => {
  const gesehene: Record<string, string> = {};
  const tracker = createInferenceTracker(
    {
      httpGet: async (url, init) => {
        gesehene[url] = String((init?.headers as Record<string, string> | undefined)?.accept ?? "");
        return { status: 200, ok: true, text: async () => (url.includes("strata") ? JSON.stringify(strataBody) : llm1) };
      },
      readFile: async () => null,
      appendFile: async () => {},
      now: () => new Date("2026-11-21T12:00:00.000Z"),
      logger: { info() {}, warn() {}, error() {} },
    },
    [
      { id: "strata", kind: "strata", url: "http://strata/metrics" },
      { id: "halo", kind: "halogen", url: "http://halo/metrics" },
    ],
  );
  await tracker.tickNow();
  assert.equal(gesehene["http://strata/metrics"], "application/json");
  assert.match(gesehene["http://halo/metrics"] ?? "", /^text\/plain/);
});

it("Tracker: Halogen holt /health und /cache vom Host, nicht unter /metrics", async () => {
  const a = attrappen();
  const abgefragt: string[] = [];
  const tracker = createInferenceTracker(
    { ...a.deps, httpGet: async (url: string) => { abgefragt.push(url); return a.deps.httpGet(url); } },
    [{ id: "halo", kind: "halogen", url: "http://halo/metrics" }],
  );
  await tracker.tickNow();
  assert.ok(abgefragt.includes("http://halo/health"), `abgefragt: ${abgefragt.join(", ")}`);
  assert.ok(abgefragt.includes("http://halo/cache"), `abgefragt: ${abgefragt.join(", ")}`);
});

it("Tracker: Snapshot gültig, Grenzen eingehalten, kaputte Quelle bleibt sichtbar", async () => {
  const a = attrappen();
  const tracker = createInferenceTracker(a.deps, [
      { id: "strata", kind: "strata", url: "http://strata/metrics", apiKeyFile: "/tmp/key" },
      { id: "halo", kind: "halogen", url: "http://halo/metrics" },
      { id: "weg", kind: "llamacpp", url: "http://tot/elsewhere" },
    ],
    { storeFile: "r.jsonl", windowHours: 24 },
  );
  await tracker.tickNow();
  const liste = SourceListSchema.parse(tracker.sources());
  assert.deepEqual(liste.quellen.map((q) => q.id), ["strata", "halo", "weg"]);
  assert.equal(liste.quellen[2]?.status.ok, false, "Ausfall bleibt in der Liste (K9)");

  const snap = SnapshotSchema.parse(tracker.snapshot("strata"));
  assert.equal(snap.requests.length, 2);
  assert.ok(snap.perf, "Strata liefert Einzel-Requests -> Verteilung vorhanden");
  assert.ok(snap.hardware?.gpuName);
  assert.ok(JSON.stringify(snap).length < 8_192, `Antwortgröße gemessen: ${JSON.stringify(snap).length} Byte`);

  const halo = SnapshotSchema.parse(tracker.snapshot("halo"));
  assert.equal(halo.perf, null, "Gegenwert-Engine: keine erfundene Verteilung");
  assert.equal(halo.requests.length, 0);
  assert.ok(halo.hinweise.some((h) => h.includes("Verteilungen brauchen Einzel-Requests")));
  assert.equal(tracker.snapshot("unbekannt"), null);
});

it("Tracker: volle Antwort bleibt gekappt und messbar klein (K5)", async () => {
  const voll = structuredClone(strataBody) as Record<string, unknown>;
  voll.history = { tok_s: Array.from({ length: 120 }, (_, i) => 40 + i), prefill_tok_s_mean: Array.from({ length: 120 }, (_, i) => 300 + i), ram_used: Array.from({ length: 120 }, (_, i) => 60_000_000_000 + i) };
  voll.requests = Array.from({ length: 40 }, (_, i) => ({
    id: `voll-${i}`, prompt_tokens: 90_000, reused: 88_000, prompt_read: 2_000 + i * 100, output_tokens: 400,
    prompt_ms: 1_200, decode_ms: 6_000, first_engine_token_s: 1.1, finish: "stop", hit_rate: 0.9,
  }));
  const tracker = createInferenceTracker(
    {
      httpGet: async () => ({ status: 200, ok: true, text: async () => JSON.stringify(voll) }),
      readFile: async () => null,
      appendFile: async () => {},
      now: () => new Date("2026-11-21T12:00:00.000Z"),
      logger: { info() {}, warn() {}, error() {} },
    },
    [{ id: "strata", kind: "strata", url: "http://strata/metrics" }],
  );
  await tracker.tickNow();
  const snap = SnapshotSchema.parse(tracker.snapshot("strata"));
  assert.equal(snap.history.decodeTokS.length, 120);
  assert.equal(snap.requests.length, 12, "Requests sind gekappt");
  const groesse = JSON.stringify(snap).length;
  assert.ok(groesse < 12_000, `volle Antwort gemessen: ${groesse} Byte`);
});

it("Tracker: Raten entstehen erst über den zweiten Poll derselben Quelle", async () => {
  let abrufe = 0;
  const uhr = { ms: Date.parse("2026-11-21T12:00:00.000Z") };
  const tracker = createInferenceTracker(
    {
      httpGet: async (url: string) => ({
        status: 200,
        ok: true,
        text: async () => (url === "http://halo/metrics" ? (abrufe++ === 0 ? llm1 : llm2) : "{}"),
      }),
      readFile: async () => null,
      appendFile: async () => {},
      now: () => {
        uhr.ms += 5_000;
        return new Date(uhr.ms);
      },
      logger: { info() {}, warn() {}, error() {} },
    },
    [{ id: "halo", kind: "halogen", url: "http://halo/metrics" }],
  );
  await tracker.tickNow();
  assert.equal(tracker.snapshot("halo")?.totals?.window, null, "erster Poll: noch keine Rate");
  await tracker.tickNow();
  const snap = tracker.snapshot("halo");
  assert.ok(snap);
  assert.equal(snap.totals?.window?.read, 580);
  assert.ok((snap.totals?.window?.prefillTokS ?? 0) > 0, "zweiter Poll: Rate aus Zähler-Delta");
  assert.ok((snap.live?.decodeTokS ?? 0) > 0, "Gemeldete Gegenwerte bleiben sichtbar");
});

it("Tracker: BUG-0436 — eine Warnung je Zustandswechsel statt je Abruf, und der Satz sagt, was los ist", async () => {
  const a = attrappen();
  let erreichbar = false;
  const warnungen: string[] = [];
  const infos: string[] = [];
  const tracker = createInferenceTracker(
    {
      ...a.deps,
      httpGet: async () => (erreichbar ? { status: 200, ok: true, text: async () => llm1 } : { status: 404, ok: false, text: async () => "" }),
      logger: { info: (m) => infos.push(m), warn: (m) => warnungen.push(m), error() {} },
    },
    [{ id: "weg", kind: "llamacpp", url: "http://tot/elsewhere", label: "evox2 · halogen" }],
    { storeFile: "r.jsonl", windowHours: 24 },
  );
  for (let i = 0; i < 5; i++) await tracker.tickNow();
  const status = tracker.sources().quellen[0]!.status;
  assert.equal(status.ok, false);
  assert.match(status.error, /^Modell-Dienst „evox2 · halogen“ auf tot antwortet mit HTTP 404; Messwerte sind gerade nicht verfügbar\.$/, `Satz statt roher Meldung: ${JSON.stringify(status)}`);
  assert.equal(warnungen.length, 1, `eine Warnung nach fünf Fehlabrufen erwartet, erhalten: ${JSON.stringify(warnungen)}`);
  assert.ok(warnungen[0]!.includes(status.error), "die Warnung trägt denselben Satz wie die Quellenliste");

  erreichbar = true;
  await tracker.tickNow();
  assert.equal(tracker.sources().quellen[0]!.status.ok, true);
  assert.ok(infos.some((m) => m.includes("wieder erreichbar")), `Comeback gemeldet: ${JSON.stringify(infos)}`);

  erreichbar = false;
  await tracker.tickNow();
  await tracker.tickNow();
  assert.equal(warnungen.length, 2, "der zweite Ausfall wird erneut einmal gemeldet");
});
