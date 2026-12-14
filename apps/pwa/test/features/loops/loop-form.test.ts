import { describe, expect, it } from "vitest";
import type { LoopInfo, LoopCapabilities, LoopOnboarding } from "@ancientvoid/contracts";
import { applyLoopSpec, defaultLoopSpec, loopBlocker, onboardProjectDefaults, onboardSelectDefaults } from "../../../src/features/loops/domain/loop-form.ts";
import { filterTargets } from "../../../src/features/loops/domain/targets.ts";

describe("applyLoopSpec (BUG-0337)", () => {
  it("eine späte Options-Patch-Funktion behält die neuere Betriebsart", () => {
    const afterDark = { id: "ralph-hub", mode: "dark", options: { agent: "cursor" } };
    // Vorberelegung kam mit dem Stand vor der Dark-Wahl (goal-gate) — als Funktion auf den aktuellen Stand.
    const next = applyLoopSpec(afterDark, (prev) =>
      prev ? { ...prev, options: { ...prev.options, model: "auto" } } : prev,
    );
    expect(next).toEqual({ id: "ralph-hub", mode: "dark", options: { agent: "cursor", model: "auto" } });
  });

  it("ein absoluter Stand ersetzt den aktuellen", () => {
    expect(applyLoopSpec({ id: "ralph-hub", mode: "goal-gate" }, { id: "ralph-hub", mode: "dark" })).toEqual({
      id: "ralph-hub",
      mode: "dark",
    });
  });
});

const caps = (over: Partial<LoopCapabilities>): LoopCapabilities => ({ agents: "external", intake: ["backlog"], modes: [], riskyModes: [], orchestrators: [], controls: [], gates: [], asks: "none", options: [], ...over });
const info = (c: LoopCapabilities): LoopInfo => ({ id: "x", label: "X", description: "", transport: "cli", available: true, capabilities: c });

describe("loopBlocker: Onboarding mit und ohne Geheimnis (T26.4, EPIC-P26)", () => {
  it("ohne secret-Feld wird kein Geheimnis verlangt, sobald die Pflichtfelder stehen", () => {
    const onboarding = { optionKey: "anbindung", label: "Factory-Projekt einrichten", fields: [{ key: "root", label: "Projektpfad", kind: "text" as const, required: true }] };
    const i = info(caps({ options: [{ key: "anbindung", label: "Anbindung", kind: "select" as const, choices: [{ value: "+neu", label: "neu" }] }], onboarding }));
    expect(loopBlocker(i, { id: "x", options: { anbindung: "+neu" } }, true, { values: { root: "/tmp/p" }, secret: "" })).toBeNull();
    expect(loopBlocker(i, { id: "x", options: { anbindung: "+neu" } }, true, { values: {}, secret: "" })).toBe("Projektpfad fehlt");
  });

  it("mit secret-Feld bleibt die Altregel: fehlendes Geheimnis blockiert (aSPARK)", () => {
    const onboarding = { optionKey: "line", label: "Linie", fields: [], secret: { label: "Repo-Token" } };
    const i = info(caps({ options: [{ key: "line", label: "Linie", kind: "select" as const, choices: [{ value: "+neu", label: "neu" }] }], onboarding }));
    expect(loopBlocker(i, { id: "x", options: { line: "+neu" } }, true, { values: {}, secret: "" })).toBe("Repo-Token fehlt");
  });
});

describe("onboardSelectDefaults: angezeigte Select-Vorgaben gelten als gewählt (Nutzerfund 2026-10-30)", () => {
  const onboarding: LoopOnboarding = {
    optionKey: "line",
    label: "Neues Repo anbinden",
    fields: [
      { key: "art", label: "Art", kind: "select", required: true, choices: [{ value: "projekt", label: "Projekt" }, { value: "umgebung", label: "Umgebung" }] },
      { key: "root", label: "Projektpfad", kind: "text", required: true },
    ],
  };

  it("leere Pflicht-Selects bekommen ihre erste Wahl in den Zustand", () => {
    expect(onboardSelectDefaults(onboarding, {})).toEqual({ art: "projekt" });
  });

  it("eine eigene Wahl wird nie überschrieben, Textfelder werden nicht vorbefüllt", () => {
    const values = { art: "umgebung", root: "" };
    expect(onboardSelectDefaults(onboarding, values)).toBe(values);
  });

  it("zusammen mit loopBlocker blockiert danach nur, was wirklich fehlt", () => {
    const i = info(caps({ options: [{ key: "line", label: "Linie", kind: "select", choices: [{ value: "+neu", label: "neu" }] }], onboarding }));
    const spec = { id: "x", options: { line: "+neu" } };
    const draft = { values: onboardSelectDefaults(onboarding, {}), secret: "" };
    expect(loopBlocker(i, spec, true, draft)).toBe("Projektpfad fehlt");
  });

  it("eine leere erste Wahl (securesight „Modell“, BUG-0083) ist Fixpunkt: kein neues Objekt, kein endloser Render-Loop", () => {
    const mitLeererWahl: LoopOnboarding = {
      optionKey: "anbindung",
      label: "Factory-Projekt einrichten",
      fields: [
        { key: "modus", label: "Betriebsmodus", kind: "select", required: true, choices: [{ value: "a", label: "a" }] },
        { key: "provider", label: "Provider", kind: "select", required: true, choices: [{ value: "anthropic", label: "Anthropic" }, { value: "zai", label: "Z.ai" }] },
        { key: "modell", label: "Modell", kind: "select", choices: [{ value: "", label: "Standard-Routing der Factory" }, { value: "zai/glm-5.3", label: "glm-5.3 (Z.ai)" }] },
      ],
    };
    const first = onboardSelectDefaults(mitLeererWahl, {});
    expect(first).toEqual({ modus: "a", provider: "anthropic" });
    // Der erneute Durchlauf über das eigene Ergebnis darf nichts Neues anlegen —
    // sonst setzt der Effect in LoopPicker bei jedem Render einen neuen Zustand.
    expect(onboardSelectDefaults(mitLeererWahl, first)).toBe(first);
    expect(onboardSelectDefaults(mitLeererWahl, { ...first, provider: "zai" })).toEqual({ modus: "a", provider: "zai" });
  });
});

describe("onboardProjectDefaults: prefill „project“ füllt aus der Dialog-Auswahl (ADR-0045)", () => {
  const onboarding: LoopOnboarding = {
    optionKey: "anbindung",
    label: "Factory-Projekt einrichten",
    fields: [{ key: "root", label: "Projektpfad (absolut)", kind: "text", required: true, prefill: "project" }],
  };

  it("leeres Feld bekommt den Projektpfad, Buchhaltung hält ihn fest", () => {
    const r = onboardProjectDefaults(onboarding, {}, "/repos/alpha");
    expect(r.values).toEqual({ root: "/repos/alpha" });
    expect(r.filled).toEqual({ root: "/repos/alpha" });
  });

  it("Wechselt die Projektauswahl, folgt ein unberührtes Feld; die eigene Eingabe gewinnt", () => {
    const first = onboardProjectDefaults(onboarding, {}, "/repos/alpha");
    const second = onboardProjectDefaults(onboarding, first.values, "/repos/beta", first.filled);
    expect(second.values).toEqual({ root: "/repos/beta" });
    const own = { root: "/eigener/pfad" };
    const third = onboardProjectDefaults(onboarding, own, "/repos/beta", second.filled);
    expect(third.values).toBe(own);
    expect(third.filled.root).toBe("");
  });

  it("ohne prefill-Felder oder ohne Projektpfad passiert nichts", () => {
    const plain: LoopOnboarding = { optionKey: "x", label: "X", fields: [{ key: "repo", label: "Repo", kind: "text", required: true }] };
    expect(onboardProjectDefaults(plain, {}, "/p").values).toEqual({});
    expect(onboardProjectDefaults(onboarding, {}, "").values).toEqual({});
  });
});

describe("loopBlocker: Pflicht nur ohne Agent (ADR-0140)", () => {
  const befehl = "Agenten-Befehl (Prompt als {prompt} oder letztes Argument)";
  const i = info(
    caps({
      agents: "hub",
      options: [
        { key: "target", label: "Ziel", kind: "text", required: true },
        { key: "agent", label: "Agent", kind: "select", choices: [{ value: "cursor", label: "cursor" }, { value: "", label: "Eigener Befehl (unten)" }] },
        { key: "model", label: "Modell", kind: "model", of: "agent" },
        { key: "command", label: befehl, kind: "text", requiredUnless: "agent" },
      ],
    }),
  );

  it("mit Agent ist kein Befehl nötig; die Wahl „Eigener Befehl“ verlangt ihn", () => {
    expect(loopBlocker(i, { id: "x", options: { target: "T1", agent: "cursor", model: "sonnet" } }, true)).toBeNull();
    expect(loopBlocker(i, { id: "x", options: { target: "T1", agent: "" } }, true)).toBe(`${befehl} fehlt`);
    expect(loopBlocker(i, { id: "x", options: { target: "T1", agent: "", command: "claude -p {prompt}" } }, true)).toBeNull();
  });

  it("ein erfundener Agent bleibt ein eigener Weg: ohne Agent und ohne Befehl fehlt der Befehl, nicht das Ziel", () => {
    expect(loopBlocker(i, { id: "x", options: { target: "T1" } }, true)).toBe(`${befehl} fehlt`);
    expect(loopBlocker(i, { id: "x", options: { agent: "cursor" } }, true)).toBe("Ziel fehlt");
  });
});

describe("filterTargets: die Ziele eines Loops mit Suche und Art-Filter (ADR-0142)", () => {
  const t = (id: string, kind: string, label: string, done = false) => ({ id, kind, label, path: `${kind}/${id}.md`, ...(done ? { done: true } : {}) });
  const targets = [t("T96.0", "task", "EPIC-P96: Epic anlegen", true), t("EPIC-P96", "epic", "EPIC-P96 — Dark Fabric"), t("T96.1", "task", "EPIC-P96: ADR-Entwurf"), t("ADR-0141", "adr", "ADR-0141 — Worktree"), t("BUG-0334", "bug", "BUG-0334 — Checkout")];

  it("ohne Suche alles, Offene vor Erledigten", () => {
    expect(filterTargets(targets, "", "").map((x) => x.id)).toEqual(["EPIC-P96", "T96.1", "ADR-0141", "BUG-0334", "T96.0"]);
  });

  it("jedes Wort muss in Kennung, Art oder Titel stecken; die Art grenzt ein", () => {
    // Treffer in Kennung, Art oder Titel — in der Reihenfolge der Liste.
    expect(filterTargets(targets, "adr", "").map((x) => x.id)).toEqual(["T96.1", "ADR-0141"]);
    expect(filterTargets(targets, "ADR", "adr").map((x) => x.id)).toEqual(["ADR-0141"]);
    expect(filterTargets(targets, "epic-p96 entwurf", "task").map((x) => x.id)).toEqual(["T96.1"]);
    expect(filterTargets(targets, "gibt-es-nicht", "")).toEqual([]);
  });

  it("höchstens 50 Treffer — der Rest steht in der Hinweiszeile", () => {
    const many = Array.from({ length: 80 }, (_, i) => t(`BUG-${String(i).padStart(4, "0")}`, "bug", `Bug ${i}`));
    expect(filterTargets(many, "", "")).toHaveLength(50);
    expect(filterTargets(many, "", "", 80)).toHaveLength(80);
  });
});

describe("defaultLoopSpec: Freigabe-Schalter sind nie vorbelegt (A2, Startvertrag)", () => {
  it("`defined` (Schalter) startet auf \"false\", nie auf einer Bestätigung", () => {
    const i = info(caps({ modes: ["goal-gate", "dark"], riskyModes: ["dark"], options: [{ key: "defined", label: "Dark: alles festgelegt", kind: "toggle" as const }] }));
    expect(defaultLoopSpec(i).options?.defined).toBe("false");
  });
});
