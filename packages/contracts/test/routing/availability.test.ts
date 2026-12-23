import { describe, expect, it } from "vitest";
import {
  ROUTING_DEFAULT_THRESHOLDS,
  cloudAvailability,
  collectAvailability,
  localAvailability,
  parseRoutingPolicy,
  readBusySlots,
  routeTask,
  type MeasurementSeries,
  type ProviderAvailability,
  type QuotaObservation,
  type RoutingEnvironment,
  type RoutingFetch,
  type RoutingProviderSource,
  type RoutingTask,
} from "../../src/index.ts";

/**
 * EPIC-P102 T102.3 (ADR-0159): Verfügbarkeit aus Beobachtungen — Fixture-Tests für AC-P102-3,
 * AC-P102-14 und den Verfügbarkeits-Teil von AC-P102-15. Kein Netz: die Fetcher sind injiziert.
 *
 * Die Formen von `/health` und `/metrics` sind die, die das Repo bereits liest
 * (`apps/hub/test/features/aimetrics/halogen.test.ts`, `…/sampler.test.ts`; ADR-0078 und Nachträge).
 */

const JETZT = "2026-12-23T17:30:00.000Z";
const ENDE = "2026-12-23T18:00:00.000Z";
const SPAETER = "2026-12-23T22:00:00.000Z";
/** 17:50 Uhr — 30 min nach einer 429 um 17:20 Uhr. */
const BIS = "2026-12-23T17:50:00.000Z";
const MINUTE = 60_000;
const vor = (minuten: number): string => new Date(Date.parse(JETZT) - minuten * MINUTE).toISOString();

/** `/health` von Halogen, wie der Hub es bereits kennt. */
const HEALTH = JSON.stringify({
  status: "ok",
  model: "fixture/local",
  queued: 0,
  in_flight: 1,
  busy: true,
  busy_for_s: 12.5,
  slots: 2,
  context: 216064,
  kv_pool_positions: 216064,
  version: { api: "0.18.2" },
});
/** `/metrics` von Halogen ab 0.18: llama.cpp-Namen plus `halogen:*`. */
const METRICS = [
  "# TYPE llamacpp:requests_processing gauge",
  "llamacpp:requests_processing 1",
  "# TYPE llamacpp:requests_deferred gauge",
  "llamacpp:requests_deferred 0",
  "# TYPE halogen:requests_total counter",
  "halogen:requests_total 40",
  "# TYPE llamacpp:spec_decode_num_accepted_tokens_per_pos_total counter",
  'llamacpp:spec_decode_num_accepted_tokens_per_pos_total{position="0"} 30',
].join("\n");

const KEINE_MESSSERIE: MeasurementSeries = { active: false, name: null };

/** Ein Kontingent-Stand (ADR-0004): je Fenster Verbrauch und Reset, gemeldet zu `observedAt`. */
const kontingent = (verbraucht: readonly number[], resetsAt: readonly string[] = [ENDE], observedAt = JETZT): QuotaObservation => ({
  quota: {
    windows: verbraucht.map((nutzung, i) => ({ id: i === 0 ? "five_hour" : "seven_day", utilization: nutzung, resetsAt: resetsAt[i] ?? ENDE })),
  },
  observedAt,
});

const cloud = (eingabe: Partial<Parameters<typeof cloudAvailability>[0]> = {}): ProviderAvailability =>
  cloudAvailability({ quota: null, rateLimit: null, running: 0, parallelism: 2, thresholds: ROUTING_DEFAULT_THRESHOLDS, now: JETZT, ...eingabe });
const lokal = (eingabe: Partial<Parameters<typeof localAvailability>[0]> = {}): ProviderAvailability =>
  localAvailability({ probe: { tunnel: "up", health: HEALTH, metrics: METRICS }, measurementSeries: KEINE_MESSSERIE, running: 0, parallelism: 1, ...eingabe });

describe("readBusySlots — /metrics von Halogen (Prometheus-Text)", () => {
  it("liest genau ein Sample llamacpp:requests_processing", () => {
    expect(readBusySlots(METRICS)).toBe(1);
    expect(readBusySlots('llamacpp:requests_processing{model="fixture/local"} 2\n')).toBe(2);
  });

  it.each([
    ["ohne den Zähler", "halogen:requests_total 40\n"],
    ["zweimal vorhanden — nicht eindeutig", "llamacpp:requests_processing 1\nllamacpp:requests_processing 2\n"],
    ["ohne Zahl", "llamacpp:requests_processing NaN\n"],
    ["leer", ""],
  ])("bleibt bei %s unbekannt (null), statt 0 zu erfinden", (_name, text) => {
    expect(readBusySlots(text)).toBeNull();
  });
});

describe("cloudAvailability — Kontingent aus UsageQuota (ADR-0004)", () => {
  it.each([
    { name: "69 % sind frei", verbraucht: [0.69, 0.2], zustand: "free" },
    { name: "70 % nehmen nur noch Stufe S an", verbraucht: [0.7, 0.2], zustand: "scarce" },
    { name: "72 % nehmen nur noch Stufe S an", verbraucht: [0.72, 0.28], zustand: "scarce" },
    { name: "das vollste Fenster zählt, nicht das leerste", verbraucht: [0.2, 0.85], zustand: "scarce" },
    { name: "95 % sind ausgeschlossen", verbraucht: [0.95, 0.3], zustand: "excluded" },
    { name: "über 100 %, wie live erfasst (1.03), sind ausgeschlossen", verbraucht: [1.03, 0.3], zustand: "excluded" },
  ] satisfies readonly { name: string; verbraucht: number[]; zustand: ProviderAvailability["state"] }[])("$name", ({ verbraucht, zustand }) => {
    expect(cloud({ quota: kontingent(verbraucht) }).state).toBe(zustand);
  });

  it("knapp: nur Stufe S, mit der Restreserve", () => {
    expect(cloud({ quota: kontingent([0.72, 0.28]), running: 1 })).toEqual({
      state: "scarce",
      minTier: "S",
      reason: { code: "quota_scarce", text: "Kontingent 72 % verbraucht: nur noch Stufe S (Reserve für Planung und Review)" },
      reserve: 0.28,
      running: 1,
    });
    expect(cloud({ quota: kontingent([0.25, 0.1]) })).toMatchObject({ state: "free", reserve: 0.75 });
  });

  it("ausgeschlossen bis zum gemeldeten Reset, die Zeit im Grund — bei mehreren Fenstern bis zum spätesten", () => {
    expect(cloud({ quota: kontingent([0.97, 0.4]) })).toMatchObject({
      state: "excluded",
      until: ENDE,
      reason: { code: "quota_exhausted", text: `Kontingent 97 % verbraucht: ausgeschlossen bis ${ENDE}` },
    });
    expect(cloud({ quota: kontingent([0.97, 0.96], [ENDE, SPAETER]) })).toMatchObject({ state: "excluded", until: SPAETER, reason: { code: "quota_exhausted" } });
  });

  it("429 ⇒ ausgeschlossen bis Reset, die Zeit im Grund — auch bei freiem Kontingent", () => {
    const verfuegbarkeit = cloud({ quota: kontingent([0.1, 0.1]), rateLimit: { at: vor(1), resetAt: ENDE } });
    expect(verfuegbarkeit).toMatchObject({ state: "excluded", until: ENDE, reason: { code: "rate_limited", text: `429-Antwort: ausgeschlossen bis ${ENDE}` } });
    expect(cloud({ quota: kontingent([0, 0]), rateLimit: { at: vor(1), resetAt: ENDE } }).state).toBe("excluded");
  });

  it("eine 429, deren Reset vorbei ist, wirkt nicht mehr", () => {
    expect(cloud({ quota: kontingent([0.1, 0.1]), rateLimit: { at: vor(40), resetAt: vor(5) } }).state).toBe("free");
  });

  it("eine 429 ohne gemeldeten Reset wirkt so lange, wie ein Kontingent-Stand als frisch gilt", () => {
    // Gemeldet um 17:20 Uhr; 30 min später ist sie nicht mehr frisch.
    expect(cloud({ rateLimit: { at: vor(10), resetAt: null } })).toMatchObject({
      state: "excluded",
      until: BIS,
      reason: { code: "rate_limited", text: `429-Antwort ohne gemeldeten Reset: ausgeschlossen bis ${BIS}` },
    });
    expect(cloud({ rateLimit: { at: vor(31), resetAt: null } })).toMatchObject({ state: "scarce", reason: { code: "quota_unknown" } });
  });

  it("veralteter Stand ⇒ „Stand unbekannt“ wie knapp behandelt — nie frei, auch wenn der alte Wert niedrig war (AC-P102-14)", () => {
    expect(cloud({ quota: kontingent([0.05, 0.05], [ENDE], vor(31)) })).toMatchObject({
      state: "scarce",
      minTier: "S",
      reserve: null,
      reason: { code: "quota_unknown", text: "Stand unbekannt (Stand älter als 30 min): wie knapp behandelt, nur Stufe S" },
    });
  });

  it("fehlender Stand ⇒ „Stand unbekannt“", () => {
    expect(cloud({ quota: null })).toMatchObject({
      state: "scarce",
      minTier: "S",
      reserve: null,
      reason: { code: "quota_unknown", text: "Stand unbekannt (keine Meldung): wie knapp behandelt, nur Stufe S" },
    });
  });

  it("30 min alt ist noch frisch; ein Stand aus der Zukunft gilt nicht als frisch", () => {
    expect(cloud({ quota: kontingent([0.05, 0.05], [ENDE], vor(30)) }).state).toBe("free");
    expect(cloud({ quota: kontingent([0.05, 0.05], [ENDE], vor(-1)) })).toMatchObject({ state: "scarce", reason: { code: "quota_unknown" } });
  });

  it("Parallelität erreicht ⇒ für einen weiteren Dispatch nicht verfügbar, auch bei freiem Kontingent", () => {
    expect(cloud({ quota: kontingent([0.1, 0.1]), running: 2, parallelism: 2 })).toMatchObject({
      state: "excluded",
      until: null,
      reason: { code: "parallelism_limit", text: "Parallelität erreicht (2 von 2 Dispatches)" },
    });
    expect(cloud({ quota: kontingent([0.1, 0.1]), running: 1, parallelism: 2 }).state).toBe("free");
  });

  it("Reihenfolge der Gründe: 429 vor Ausgrenzung, Ausgrenzung vor Parallelität, Parallelität vor Unbekannt", () => {
    expect(cloud({ quota: kontingent([0.97, 0.5]), rateLimit: { at: JETZT, resetAt: ENDE }, running: 5, parallelism: 2 })).toMatchObject({ reason: { code: "rate_limited" } });
    expect(cloud({ quota: kontingent([0.97, 0.5]), running: 5, parallelism: 2 })).toMatchObject({ reason: { code: "quota_exhausted" } });
    expect(cloud({ quota: kontingent([0.8, 0.5]), running: 5, parallelism: 2 })).toMatchObject({ reason: { code: "parallelism_limit" } });
    // Unbekannt wäre knapp — an der Parallelitätsgrenze nimmt der Anbieter gar nichts an. Frei ist er nie.
    expect(cloud({ quota: null, running: 5, parallelism: 2 })).toMatchObject({ state: "excluded", reason: { code: "parallelism_limit" } });
  });
});

describe("localAvailability — Halogen, Messserien-Sperre, Parallelität", () => {
  it("frei heißt: /health grün und ein Slot in /metrics frei", () => {
    expect(lokal()).toEqual({ state: "free", reserve: null, running: 0 });
  });

  it.each([
    { name: "status error", health: JSON.stringify({ status: "error", slots: 2 }) },
    { name: "ohne status", health: JSON.stringify({ slots: 2 }) },
    { name: "kein JSON", health: "<html>503</html>" },
  ])("Halogen Health rot ($name) ⇒ L nicht verfügbar (AC-P102-3)", ({ health }) => {
    expect(lokal({ probe: { tunnel: "up", health, metrics: METRICS } })).toMatchObject({ state: "excluded", until: null, reason: { code: "local_unhealthy" } });
  });

  it("nennt den gemeldeten Status, wenn er nicht grün ist", () => {
    expect(lokal({ probe: { tunnel: "up", health: JSON.stringify({ status: "busy", slots: 2 }), metrics: METRICS } })).toMatchObject({
      reason: { code: "local_unhealthy", text: "Halogen /health nicht grün (status: busy)" },
    });
  });

  it("aktive Messserie ⇒ L gesperrt, auch wenn Halogen grün ist und ein Slot frei hat (AC-P102-3)", () => {
    expect(lokal({ measurementSeries: { active: true, name: "p84-kern-a" } })).toMatchObject({
      state: "excluded",
      until: null,
      reason: { code: "measurement_lock", text: "Messserie läuft (p84-kern-a): L gesperrt, damit Messwerte nicht verfälscht werden" },
    });
    expect(lokal({ measurementSeries: { active: true, name: null } })).toMatchObject({
      reason: { text: "Messserie läuft: L gesperrt, damit Messwerte nicht verfälscht werden" },
    });
  });

  it("kein Slot frei in /metrics ⇒ belegt; Wartende stehen im Grund", () => {
    const voll = METRICS.replace("llamacpp:requests_processing 1", "llamacpp:requests_processing 2");
    expect(lokal({ probe: { tunnel: "up", health: HEALTH, metrics: voll } })).toMatchObject({
      state: "excluded",
      reason: { code: "local_busy", text: "Kein Slot frei: 2 von 2 belegt" },
    });
    const wartend = JSON.stringify({ ...JSON.parse(HEALTH), queued: 3 });
    expect(lokal({ probe: { tunnel: "up", health: wartend, metrics: voll } })).toMatchObject({ reason: { text: "Kein Slot frei: 2 von 2 belegt, 3 warten" } });
  });

  it.each([
    { name: "/metrics antwortet nicht", metrics: null, text: "Belegung unbekannt: /metrics nicht lesbar" },
    { name: "/metrics ohne den Zähler", metrics: "halogen:requests_total 40\n", text: "Belegung unbekannt: /metrics ohne Zähler für belegte Slots" },
  ])("$name ⇒ Belegung unbekannt, nicht frei", ({ metrics, text }) => {
    expect(lokal({ probe: { tunnel: "up", health: HEALTH, metrics } })).toMatchObject({ state: "excluded", reason: { code: "slot_unknown", text } });
  });

  it("/health ohne Slotzahl ⇒ Belegung unbekannt", () => {
    expect(lokal({ probe: { tunnel: "up", health: JSON.stringify({ status: "ok" }), metrics: METRICS } })).toMatchObject({
      reason: { code: "slot_unknown", text: "Belegung unbekannt: /health nennt keine Slotzahl" },
    });
  });

  it("Parallelität 1: ein laufender Dispatch belegt den lokalen Anbieter, obwohl die Engine noch einen Slot hat", () => {
    expect(lokal({ running: 1, parallelism: 1 })).toMatchObject({
      state: "excluded",
      reason: { code: "parallelism_limit", text: "Parallelität erreicht (1 von 1 Dispatches)" },
    });
  });

  it("Tunnel gefallen ⇒ nicht verfügbar (Tunnel) und kein Fehler", () => {
    expect(lokal({ probe: { tunnel: "down", detail: "keine Verbindung" } })).toMatchObject({
      state: "excluded",
      until: null,
      reserve: null,
      running: 0,
      reason: { code: "tunnel_down", text: "nicht verfügbar (Tunnel) — keine Verbindung" },
    });
  });

  it("die Messserie schlägt den Tunnel", () => {
    expect(lokal({ measurementSeries: { active: true, name: null }, probe: { tunnel: "down", detail: "keine Verbindung" } })).toMatchObject({
      reason: { code: "measurement_lock" },
    });
  });
});

describe("collectAvailability — Beobachtung über injizierte Fetcher, ohne Netz", () => {
  const POLICY = parseRoutingPolicy({
    version: 1,
    providers: {
      "fixture-local": { tiers: { L: ["fixture/local"] } },
      "fixture-cloud": { parallelism: 2, tiers: { G: ["fixture/cloud-g"], S: ["fixture/cloud-s"] } },
    },
  });
  const LOCAL = {
    kind: "local",
    adapter: "fixture-local",
    healthUrl: "http://fixture.invalid/health",
    metricsUrl: "http://fixture.invalid/metrics",
    measurementSeries: KEINE_MESSSERIE,
    running: 0,
  } satisfies RoutingProviderSource;
  const CLOUD = { kind: "cloud", adapter: "fixture-cloud", quota: kontingent([0.2, 0.1]), rateLimit: null, running: 0 } satisfies RoutingProviderSource;

  type Antwort = { status: number; body: string } | "wirft";
  function fetcher(antworten: Record<string, Antwort> = {}): RoutingFetch & { aufrufe: string[] } {
    const aufrufe: string[] = [];
    const fetch: RoutingFetch = async (url) => {
      aufrufe.push(url);
      const antwort = antworten[url];
      if (!antwort || antwort === "wirft") throw new Error("keine Verbindung");
      return antwort;
    };
    return Object.assign(fetch, { aufrufe });
  }
  const sammeln = (fetch: RoutingFetch, sources: readonly RoutingProviderSource[] = [LOCAL], now = JETZT) => collectAvailability({ policy: POLICY, sources, fetch, now });

  it("liest /health, dann /metrics — und liefert, was die reine Ableitung auch liefert", async () => {
    const http = fetcher({ [LOCAL.healthUrl]: { status: 200, body: HEALTH }, [LOCAL.metricsUrl]: { status: 200, body: METRICS } });
    expect(await sammeln(http)).toEqual({ "fixture-local": lokal() });
    expect(http.aufrufe).toEqual([LOCAL.healthUrl, LOCAL.metricsUrl]);
  });

  it("Tunnel gefallen ⇒ nicht verfügbar (Tunnel); der Lauf bekommt ein Ergebnis, keinen Fehler (AC-P102-15)", async () => {
    expect(await sammeln(fetcher())).toEqual({ "fixture-local": lokal({ probe: { tunnel: "down", detail: "keine Verbindung" } }) });
    expect(await sammeln(fetcher({ [LOCAL.healthUrl]: "wirft" }))).toMatchObject({ "fixture-local": { reason: { code: "tunnel_down" } } });
  });

  it("/health mit HTTP 502 ⇒ nicht verfügbar (Tunnel) mit der Antwort im Grund; /metrics wird nicht mehr gefragt", async () => {
    const http = fetcher({ [LOCAL.healthUrl]: { status: 502, body: "" } });
    expect(await sammeln(http)).toMatchObject({ "fixture-local": { reason: { code: "tunnel_down", text: "nicht verfügbar (Tunnel) — HTTP 502" } } });
    expect(http.aufrufe).toEqual([LOCAL.healthUrl]);
  });

  const OHNE_METRICS: { name: string; antwort: Antwort }[] = [
    { name: "/metrics fehlt mit 404", antwort: { status: 404, body: "not found" } },
    { name: "/metrics wirft", antwort: "wirft" },
  ];
  it.each(OHNE_METRICS)("$name ⇒ Belegung unbekannt, kein Absturz", async ({ antwort }) => {
    const http = fetcher({ [LOCAL.healthUrl]: { status: 200, body: HEALTH }, [LOCAL.metricsUrl]: antwort });
    expect(await sammeln(http)).toMatchObject({ "fixture-local": { state: "excluded", reason: { code: "slot_unknown" } } });
  });

  it("eine laufende Messserie sperrt L, obwohl Halogen grün antwortet", async () => {
    const http = fetcher({ [LOCAL.healthUrl]: { status: 200, body: HEALTH }, [LOCAL.metricsUrl]: { status: 200, body: METRICS } });
    const serie: RoutingProviderSource = { ...LOCAL, measurementSeries: { active: true, name: "p87-aufgabenklassen" } };
    expect(await sammeln(http, [serie])).toMatchObject({ "fixture-local": { reason: { code: "measurement_lock", text: "Messserie läuft (p87-aufgabenklassen): L gesperrt, damit Messwerte nicht verfälscht werden" } } });
  });

  it("Cloud-Quellen brauchen kein Netz und folgen den Kontingentregeln", async () => {
    const http = fetcher();
    expect(await sammeln(http, [CLOUD])).toEqual({ "fixture-cloud": cloud({ quota: kontingent([0.2, 0.1]), parallelism: 2 }) });
    expect(http.aufrufe).toEqual([]);
  });

  it("eine Quelle ohne Policy-Eintrag erhält keinen Eintrag — sie hat kein Modell und damit nie einen Kandidaten", async () => {
    const fremd: RoutingProviderSource = { ...CLOUD, adapter: "fixture-other" };
    const http = fetcher({ [LOCAL.healthUrl]: { status: 200, body: HEALTH }, [LOCAL.metricsUrl]: { status: 200, body: METRICS } });
    expect(await sammeln(http, [fremd, LOCAL])).toEqual({ "fixture-local": lokal() });
  });

  it("durchgang: routeTask entscheidet aus der gesammelten Verfügbarkeit — Halogen Health rot ⇒ die Aufgabe geht auf G", async () => {
    const aufgabe: RoutingTask = { class: "easy", risks: [], check: "npm run test:fast", skills: [], classOrigin: "note", escalations: 0 };
    const umgebung = (availability: Record<string, ProviderAvailability>): RoutingEnvironment => ({
      policy: POLICY,
      allowlist: { adapters: ["fixture-local", "fixture-cloud"], models: ["fixture/local", "fixture/cloud-g", "fixture/cloud-s"] },
      availability,
    });
    const gruen = await sammeln(fetcher({ [LOCAL.healthUrl]: { status: 200, body: HEALTH }, [LOCAL.metricsUrl]: { status: 200, body: METRICS } }), [LOCAL, CLOUD]);
    expect(routeTask(aufgabe, umgebung(gruen))).toMatchObject({ outcome: "routed", adapter: "fixture-local", tier: "L" });
    const rot = await sammeln(fetcher({ [LOCAL.healthUrl]: { status: 200, body: JSON.stringify({ status: "error", slots: 2 }) } }), [LOCAL, CLOUD]);
    const decision = routeTask(aufgabe, umgebung(rot));
    expect(decision).toMatchObject({ outcome: "routed", adapter: "fixture-cloud", model: "fixture/cloud-g", tier: "G" });
    expect(decision.excluded.find((entry) => entry.candidate.adapter === "fixture-local")?.reason.code).toBe("local_unhealthy");
  });
});
