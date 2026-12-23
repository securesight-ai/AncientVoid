import { ZodError } from "zod";
import { describe, expect, it } from "vitest";
import {
  MAX_EVENT_PAYLOAD_BYTES,
  parseRoutingPolicy,
  routeTask,
  RoutingDecision,
  RoutingJournalEntry,
  type ProviderAvailability,
  type RoutingEnvironment,
  type RoutingReasonCode,
  type RoutingTier,
  type TaskClass,
  type TaskRisk,
} from "../../src/index.ts";
import { ALLE, aufgabe, BELEGUNG, blockiert, codes, einfrieren, ENDE, frei, geroutet, gesperrt, grundVon, knapp, POLICY, umgebung } from "./routing.support.ts";

/**
 * EPIC-P102 T102.2 (ADR-0159): `routeTask` — Tabellen über die Regeln 1–5 aus §3.3.
 * Fixtures und Helfer: `routing.support.ts`.
 */

describe("routeTask — Regel 1: Boden aus Klasse und Risiko", () => {
  it.each([
    { name: "einfach", klasse: "easy", risiko: [], pruefung: "npm test", stufe: "L" },
    { name: "mittel", klasse: "medium", risiko: [], pruefung: "npm test", stufe: "G" },
    { name: "schwer", klasse: "hard", risiko: [], pruefung: "npm test", stufe: "S" },
    { name: "gestaltung", klasse: "design", risiko: [], pruefung: "npm test", stufe: "S" },
    { name: "einfach mit Sicherheitsrisiko", klasse: "easy", risiko: ["safety"], pruefung: "npm test", stufe: "S" },
    { name: "einfach mit Schreibpfad-Risiko", klasse: "easy", risiko: ["write-path"], pruefung: "npm test", stufe: "S" },
    { name: "mittel mit beiden hebenden Risiken, ohne Prüfung", klasse: "medium", risiko: ["safety", "write-path"], pruefung: null, stufe: "S" },
    { name: "einfach mit Contract-Risiko", klasse: "easy", risiko: ["contract"], pruefung: "npm test", stufe: "L" },
    { name: "einfach mit Gestaltungs-Risiko", klasse: "easy", risiko: ["design"], pruefung: "npm test", stufe: "L" },
    { name: "einfach ohne Prüfbefehl — nie L", klasse: "easy", risiko: [], pruefung: null, stufe: "G" },
    { name: "mittel ohne Prüfbefehl", klasse: "medium", risiko: [], pruefung: null, stufe: "G" },
    { name: "schwer ohne Prüfbefehl", klasse: "hard", risiko: [], pruefung: null, stufe: "S" },
  ] satisfies readonly BodenRow[])("$name ⇒ Stufe $stufe", ({ klasse, risiko, pruefung, stufe }) => {
    const decision = geroutet(routeTask(aufgabe({ class: klasse, risks: [...risiko], check: pruefung }), umgebung()));
    expect(decision.tier).toBe(stufe);
    expect(decision.floor).toBe(stufe);
  });

  it("nennt Klasse und Herkunft der Klasse zuerst", () => {
    const decision = geroutet(routeTask(aufgabe({ class: "medium" }), umgebung()));
    expect(decision.reasons.slice(0, 2)).toEqual([
      { code: "class_floor", text: "Klasse mittel ⇒ Boden G" },
      { code: "class_origin", text: "Klasse aus dem Vermerk im Epic" },
    ]);
  });

  it.each([
    ["note", "Klasse aus dem Vermerk im Epic", false],
    ["coordinator", "Klasse vom Koordinator", false],
    ["rule", "Klasse nach Regel geschätzt", true],
    ["router", "Klasse vom Router geschätzt", true],
  ] as const)("trägt die Herkunft %s in den Grund", (classOrigin, text, geschaetzt) => {
    const grund = geroutet(routeTask(aufgabe({ classOrigin }), umgebung())).reasons.find((reason) => reason.code === "class_origin");
    expect(grund?.text).toBe(text);
    // Eine geschätzte Klasse sagt das (EPIC-P102 §3.8) — ein Vermerk oder der Koordinator nicht.
    expect(grund?.text.includes("geschätzt")).toBe(geschaetzt);
  });

  it("nennt nur Hebel, die den Boden wirklich heben", () => {
    const safety = codes(geroutet(routeTask(aufgabe({ class: "easy", risks: ["safety"] }), umgebung())));
    expect(safety).toEqual(["class_floor", "class_origin", "risk_floor", "lowest_tier", "policy_order"]);
    // Die Klasse schwer setzt den Boden schon auf S — das Risiko ändert dann nichts.
    expect(codes(geroutet(routeTask(aufgabe({ class: "hard", risks: ["safety"] }), umgebung())))).not.toContain("risk_floor");
    expect(codes(geroutet(routeTask(aufgabe({ class: "easy", check: null }), umgebung())))).toEqual([
      "class_floor",
      "class_origin",
      "no_check",
      "lowest_tier",
      "policy_order",
    ]);
    expect(codes(geroutet(routeTask(aufgabe({ class: "medium", check: null }), umgebung())))).not.toContain("no_check");
  });
});

describe("routeTask — Regel 2: Kandidaten sind Allowlist ∩ Stufe ≥ Boden ∩ verfügbar", () => {
  it("ein Modell außerhalb der Allowlist wird ausgeschlossen und mit Grund benannt", () => {
    const decision = geroutet(routeTask(aufgabe({ class: "medium" }), umgebung({}, { ...ALLE, models: ALLE.models.filter((model) => model !== "fixture/a-g") })));
    expect(decision.model).toBe("fixture/b-g");
    expect(grundVon(decision, "fixture/a-g")).toEqual({ code: "not_allowlisted", text: "Modell fixture/a-g steht nicht im Rahmen des Laufs" });
  });

  it("ein Adapter außerhalb der Allowlist fällt mit allen seinen Modellen raus", () => {
    const decision = geroutet(routeTask(aufgabe({ class: "medium" }), umgebung({}, { ...ALLE, adapters: ALLE.adapters.filter((adapter) => adapter !== "fixture-cloud-b") })));
    expect(decision.adapter).toBe("fixture-cloud-a");
    const vonB = decision.excluded.filter((entry) => entry.candidate.adapter === "fixture-cloud-b");
    expect(vonB.map((entry) => entry.reason)).toEqual([
      { code: "not_allowlisted", text: "Adapter fixture-cloud-b steht nicht im Rahmen des Laufs" },
      { code: "not_allowlisted", text: "Adapter fixture-cloud-b steht nicht im Rahmen des Laufs" },
    ]);
  });

  it("jedes Modell der Policy steht genau einmal in candidates oder excluded", () => {
    const decision = routeTask(aufgabe({ class: "medium" }), umgebung());
    const modelle = [...decision.candidates, ...decision.excluded.map((entry) => entry.candidate)].map((candidate) => candidate.model).sort();
    expect(modelle).toEqual([...ALLE.models].sort());
  });

  it("ein knapper Anbieter bleibt nur Stufe S vorbehalten — dort zählt er mit seiner Restreserve", () => {
    const knapperAnbieter = knapp("quota_scarce", "Kontingent 72 % verbraucht: nur noch Stufe S (Reserve für Planung und Review)", 0.9);
    const mittel = geroutet(routeTask(aufgabe({ class: "medium" }), umgebung({ "fixture-cloud-a": knapperAnbieter })));
    expect(mittel.model).toBe("fixture/b-g");
    expect(grundVon(mittel, "fixture/a-g")?.code).toBe("quota_scarce");
    const schwer = geroutet(routeTask(aufgabe({ class: "hard" }), umgebung({ "fixture-cloud-a": knapperAnbieter })));
    expect(schwer.model).toBe("fixture/a-s");
    expect(schwer.candidates.map((candidate) => candidate.model)).toEqual(["fixture/a-s", "fixture/b-s"]);
  });

  it("ein ausgeschlossener Anbieter ist kein Kandidat — sein Grund steht bei jedem Modell, das der Boden nicht schon ausschließt", () => {
    const erschoepft = gesperrt("quota_exhausted", `Kontingent 97 % verbraucht: ausgeschlossen bis ${ENDE}`, ENDE);
    const schwer = geroutet(routeTask(aufgabe({ class: "hard" }), umgebung({ "fixture-cloud-b": erschoepft })));
    expect(schwer.model).toBe("fixture/a-s");
    expect(grundVon(schwer, "fixture/b-s")).toEqual(erschoepft.reason);
    // Der Boden schlägt die Verfügbarkeit: G lag ohnehin unter dem Boden.
    expect(grundVon(schwer, "fixture/b-g")?.code).toBe("below_floor");
  });

  it("unbekannte Verfügbarkeit gilt nie als frei", () => {
    const ohneB: RoutingEnvironment = { policy: POLICY, allowlist: ALLE, availability: { "fixture-local": frei(null), "fixture-cloud-a": frei() } };
    const mittel = geroutet(routeTask(aufgabe({ class: "medium" }), ohneB));
    expect(mittel.model).toBe("fixture/a-g");
    expect(grundVon(mittel, "fixture/b-g")).toEqual({ code: "availability_unknown", text: "Verfügbarkeit von fixture-cloud-b unbekannt — gilt nicht als frei" });
  });
});

describe("routeTask — Regel 3: Reihenfolge", () => {
  it("die niedrigste zulässige Stufe gewinnt — L immer, wenn L zulässig und frei ist, auch ohne bekannte Reserve", () => {
    const decision = geroutet(routeTask(aufgabe({ class: "easy" }), umgebung()));
    expect(decision).toMatchObject({ adapter: "fixture-local", model: "fixture/local", tier: "L", floor: "L" });
    expect(codes(decision)).toEqual(["class_floor", "class_origin", "local_first"]);
    // Kandidaten in bevorzugter Reihenfolge, der Gewinner zuerst.
    expect(decision.candidates.map((candidate) => `${candidate.tier}:${candidate.model}`)).toEqual([
      "L:fixture/local",
      "G:fixture/a-g",
      "G:fixture/b-g",
      "S:fixture/a-s",
      "S:fixture/b-s",
    ]);
  });

  it.each([
    { name: "Messserie sperrt L", verfuegbarkeit: gesperrt("measurement_lock", "Messserie läuft: L gesperrt") },
    { name: "der Tunnel gefallen ist", verfuegbarkeit: gesperrt("tunnel_down", "nicht verfügbar (Tunnel)") },
    { name: "Halogen Health rot ist", verfuegbarkeit: gesperrt("local_unhealthy", "Halogen /health nicht grün") },
    { name: "die Parallelität erreicht ist", verfuegbarkeit: gesperrt("parallelism_limit", "Parallelität erreicht: 1 von 1") },
  ] satisfies readonly SperrRow[])("L ist nicht frei, wenn $name — dann kommt G", ({ verfuegbarkeit }) => {
    const decision = geroutet(routeTask(aufgabe({ class: "easy" }), umgebung({ "fixture-local": verfuegbarkeit })));
    expect(decision.tier).toBe("G");
    expect(grundVon(decision, "fixture/local")).toEqual(verfuegbarkeit.reason);
  });

  it.each([
    { name: "die größere Restreserve gewinnt", a: frei(0.2), b: frei(0.6), model: "fixture/b-g", code: "largest_reserve", text: "Größte Restreserve: 60 % gegenüber 20 %" },
    { name: "bei gleicher Reserve der mit weniger laufenden Dispatches gewinnt", a: frei(0.5, 2), b: frei(0.5, 1), model: "fixture/b-g", code: "fewer_running", text: "Weniger laufende Dispatches: 1 gegenüber 2" },
    { name: "bei gleichem Stand die Reihenfolge der Policy gilt", a: frei(0.5), b: frei(0.5), model: "fixture/a-g", code: "policy_order", text: "Gleicher Stand an Reserve und Dispatches: Reihenfolge der Policy" },
    { name: "unbekannte Reserve weniger zählt als jede bekannte", a: frei(null), b: frei(0.05), model: "fixture/b-g", code: "largest_reserve", text: "Größte Restreserve: 5 % (beim nächsten unbekannt)" },
    { name: "bei unbekannter Reserve die Dispatches entscheiden", a: frei(null, 1), b: frei(null, 0), model: "fixture/b-g", code: "fewer_running", text: "Weniger laufende Dispatches: 0 gegenüber 1" },
    { name: "bei unbekannter Reserve und gleicher Belegung die Policy gilt", a: frei(null), b: frei(null), model: "fixture/a-g", code: "policy_order", text: "Gleicher Stand an Reserve und Dispatches: Reihenfolge der Policy" },
    { name: "die Reserve vor den Dispatches zählt", a: frei(0.6, 3), b: frei(0.4, 0), model: "fixture/a-g", code: "largest_reserve", text: "Größte Restreserve: 60 % gegenüber 40 %" },
  ] satisfies readonly ReihenfolgeRow[])("in einer Stufe $name", ({ a, b, model, code, text }) => {
    const decision = geroutet(routeTask(aufgabe({ class: "medium" }), umgebung({ "fixture-cloud-a": a, "fixture-cloud-b": b })));
    expect(decision.model).toBe(model);
    expect(decision.reasons.at(-1)).toEqual({ code, text });
  });
});

describe("routeTask — Regel 4: Eskalation", () => {
  it.each([
    { name: "einfach, eine Eskalation", class: "easy", escalations: 1, stufe: "G" },
    { name: "einfach, zwei Eskalationen", class: "easy", escalations: 2, stufe: "S" },
    { name: "mittel, eine Eskalation", class: "medium", escalations: 1, stufe: "S" },
    { name: "mittel, zwei Eskalationen", class: "medium", escalations: 2, stufe: "S" },
    { name: "schwer, zwei Eskalationen", class: "hard", escalations: 2, stufe: "S" },
    { name: "gestaltung, zwei Eskalationen", class: "design", escalations: 2, stufe: "S" },
  ] satisfies readonly EskalationsRow[])("$name ⇒ Ende bei $stufe", ({ class: klasse, escalations, stufe }) => {
    const decision = geroutet(routeTask(aufgabe({ class: klasse, escalations }), umgebung()));
    expect(decision.tier).toBe(stufe);
    expect(decision.floor).toBe(stufe);
  });

  it("jede Eskalation hebt genau eine Stufe und steht mit Grund in der Entscheidung", () => {
    const eine = geroutet(routeTask(aufgabe({ escalations: 1 }), umgebung()));
    expect(eine.reasons[2]).toEqual({ code: "escalation", text: "Eskalation 1 von 2: Boden G" });
    const zwei = geroutet(routeTask(aufgabe({ escalations: 2 }), umgebung()));
    expect(zwei.reasons[2]).toEqual({ code: "escalation", text: "Eskalation 2 von 2: Boden S (höchste Stufe)" });
    expect(codes(geroutet(routeTask(aufgabe(), umgebung())))).not.toContain("escalation");
  });

  it("eine dritte Eskalation gibt es nicht — der Aufrufer erhält einen Fehler, keine Entscheidung", () => {
    expect(() => routeTask(aufgabe({ escalations: 3 }), umgebung())).toThrow(ZodError);
  });
});

describe("routeTask — Regel 5: Ergebnis und leere Kandidatenmenge", () => {
  it("leere Menge ⇒ blocked mit Grund, ohne adapter und model", () => {
    const decision = blockiert(
      routeTask(
        aufgabe({ class: "hard" }),
        umgebung({
          "fixture-cloud-a": gesperrt("quota_exhausted", `Kontingent 97 % verbraucht: ausgeschlossen bis ${ENDE}`, ENDE),
          "fixture-cloud-b": gesperrt("tunnel_down", "nicht verfügbar (Tunnel)"),
        }),
      ),
    );
    expect(decision).not.toHaveProperty("adapter");
    expect(decision).not.toHaveProperty("model");
    expect(decision.candidates).toEqual([]);
    expect(decision.floor).toBe("S");
    expect(decision.reasons).toEqual([
      { code: "quota_exhausted", text: `Kontingent 97 % verbraucht: ausgeschlossen bis ${ENDE}` },
      { code: "tunnel_down", text: "nicht verfügbar (Tunnel)" },
    ]);
    expect(decision.excluded.map((entry) => entry.candidate.model)).toEqual(ALLE.models);
  });

  it("kein stiller Rückfall: ein freier Anbieter außerhalb der Allowlist wird nicht gewählt (Factory REQ-2201)", () => {
    const nurA = { adapters: ["fixture-cloud-a"], models: ["fixture/a-g", "fixture/a-s"] };
    const decision = blockiert(
      routeTask(aufgabe({ class: "medium" }), umgebung({ "fixture-cloud-a": gesperrt("rate_limited", `429-Antwort: ausgeschlossen bis ${ENDE}`, ENDE) }, nurA)),
    );
    // fixture-cloud-b ist frei — und wird trotzdem nicht genommen.
    expect(grundVon(decision, "fixture/b-g")?.code).toBe("not_allowlisted");
    expect(new Set(codes(decision))).toEqual(new Set(["rate_limited", "not_allowlisted"]));
  });

  it("derselbe Grund steht in blocked nur einmal, egal wie viele Modelle er trifft", () => {
    const grund = { code: "quota_exhausted" as const, text: `Kontingent 98 % verbraucht: ausgeschlossen bis ${ENDE}` };
    const decision = blockiert(
      routeTask(aufgabe({ class: "hard" }), umgebung({ "fixture-cloud-a": gesperrt(grund.code, grund.text, ENDE), "fixture-cloud-b": gesperrt(grund.code, grund.text, ENDE) })),
    );
    expect(decision.reasons).toEqual([grund]);
  });

  it("Modelle unter dem Boden sind kein Grund — außer nichts steht auf dem Boden", () => {
    const nurSchwach: RoutingEnvironment = {
      policy: parseRoutingPolicy({
        version: 1,
        providers: {
          "fixture-local": { tiers: { L: ["fixture/local"] } },
          "fixture-cloud-a": { tiers: { G: ["fixture/a-g"] } },
        },
      }),
      allowlist: { adapters: ["fixture-local", "fixture-cloud-a"], models: ["fixture/local", "fixture/a-g"] },
      availability: { "fixture-local": frei(null), "fixture-cloud-a": frei() },
    };
    const decision = blockiert(routeTask(aufgabe({ class: "hard" }), nurSchwach));
    expect(decision.reasons).toEqual([
      { code: "below_floor", text: "Stufe L liegt unter dem Boden S" },
      { code: "below_floor", text: "Stufe G liegt unter dem Boden S" },
    ]);
  });

  it("der Boden schlägt Allowlist und Verfügbarkeit — was unter dem Boden liegt, konnte nie helfen", () => {
    const gesperrtUndSchwach: RoutingEnvironment = {
      policy: parseRoutingPolicy({
        version: 1,
        providers: {
          "fixture-cloud-a": { parallelism: 2, tiers: { S: ["fixture/a-s"] } },
          "fixture-cloud-b": { parallelism: 2, tiers: { G: ["fixture/b-g"] } },
        },
      }),
      allowlist: { adapters: ["fixture-cloud-a"], models: ["fixture/a-s"] },
      availability: { "fixture-cloud-a": gesperrt("rate_limited", `429-Antwort: ausgeschlossen bis ${ENDE}`, ENDE) },
    };
    const decision = blockiert(routeTask(aufgabe({ class: "hard" }), gesperrtUndSchwach));
    // fixture-cloud-b hat nur Stufe G — dass es außerdem außerhalb des Rahmens steht, ändert an der Sperre nichts.
    expect(grundVon(decision, "fixture/b-g")?.code).toBe("below_floor");
    expect(decision.reasons).toEqual([{ code: "rate_limited", text: `429-Antwort: ausgeschlossen bis ${ENDE}` }]);
  });

  it("ohne jeden Kandidaten im Rahmen sagt blocked, woran es lag", () => {
    const decision = blockiert(routeTask(aufgabe(), umgebung({}, { adapters: [], models: [] })));
    expect(decision.floor).toBe("L");
    expect(new Set(codes(decision))).toEqual(new Set(["not_allowlisted"]));
    expect(decision.excluded).toHaveLength(ALLE.models.length);
  });
});

describe("routeTask — Vertrag und Reinheit", () => {
  it("ist rein: gleiche Eingabe, gleiche Entscheidung; die Eingaben bleiben unverändert", () => {
    const task = aufgabe({ class: "medium", risks: ["contract"], skills: ["write-tests"], classOrigin: "coordinator" });
    const env = umgebung({ "fixture-cloud-a": knapp("quota_unknown", "Stand unbekannt: wie knapp behandelt") });
    einfrieren(task);
    einfrieren(env);
    const vorher = JSON.stringify({ task, env });
    const erste = routeTask(task, env);
    expect(JSON.stringify({ task, env })).toBe(vorher);
    expect(routeTask(task, env)).toEqual(erste);
  });

  it("jede Entscheidung entspricht dem veröffentlichten Schema", () => {
    const entscheidungen = [
      routeTask(aufgabe(), umgebung()),
      routeTask(aufgabe({ class: "hard", risks: ["safety"], escalations: 2 }), umgebung()),
      routeTask(aufgabe({ class: "easy" }), umgebung({}, { adapters: [], models: [] })),
    ];
    for (const decision of entscheidungen) expect(RoutingDecision.safeParse(decision).success).toBe(true);
  });

  it("ungültige Eingaben werfen am Eingang, statt still eine Entscheidung zu bauen", () => {
    expect(() => routeTask(aufgabe({ class: "unbekannt" as TaskClass }), umgebung())).toThrow(ZodError);
    expect(() => routeTask(aufgabe({ check: "   " }), umgebung())).toThrow(ZodError);
    expect(() => routeTask(aufgabe({ risks: ["safety", "safety", "safety", "safety", "safety"] }), umgebung())).toThrow(ZodError);
    expect(() => routeTask(aufgabe(), { ...umgebung(), availability: { ...BELEGUNG, "fixture-cloud-a": frei(1.5) } })).toThrow(ZodError);
    expect(() => routeTask(aufgabe(), { ...umgebung(), allowlist: { adapters: [], models: [], extra: true } } as never)).toThrow(ZodError);
  });

  it("der Journal-Eintrag einer echten Entscheidung mit fünf ausgeschlossenen Kandidaten bleibt unter K5", () => {
    const task = aufgabe({ class: "hard", risks: ["safety", "write-path"], skills: ["write-tests", "bugfix"], classOrigin: "rule", escalations: 2 });
    const decision = routeTask(task, umgebung({}, { adapters: [], models: [] }));
    const json = JSON.stringify(RoutingJournalEntry.parse({ version: 1, at: ENDE, scope: { kind: "swarm", id: "swarm-1", task: "T3" }, task, decision }));
    expect(Buffer.byteLength(json, "utf8")).toBeLessThanOrEqual(MAX_EVENT_PAYLOAD_BYTES);
  });
});

interface BodenRow {
  name: string;
  klasse: TaskClass;
  risiko: readonly TaskRisk[];
  pruefung: string | null;
  stufe: RoutingTier;
}
interface SperrRow {
  name: string;
  verfuegbarkeit: Extract<ProviderAvailability, { state: "excluded" }>;
}
interface ReihenfolgeRow {
  name: string;
  a: ProviderAvailability;
  b: ProviderAvailability;
  model: string;
  code: RoutingReasonCode;
  text: string;
}
interface EskalationsRow {
  name: string;
  class: TaskClass;
  escalations: number;
  stufe: RoutingTier;
}
