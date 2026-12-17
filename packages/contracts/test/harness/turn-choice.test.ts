import { describe, expect, it } from "vitest";
import { basicFeatures, SteerInput, type HarnessFeatures } from "../../src/harness/adapter.ts";
import { refuseSteer } from "../../src/harness/gates.ts";

/**
 * EPIC-P117 T117.2 / ADR-0155 §2: Einmalwahl — der Vertrag. Ein Prompt darf `model`
 * für genau einen Zug tragen; `HarnessFeatures.turnModel` meldet, ob der Adapter das
 * kann (fehlend = `none`). `refuseSteer` lehnt ohne Fähigkeit und bei ungültiger ID ab,
 * bevor der Adapter etwas sieht (ADR-0018). Ein Prompt ohne `model` bleibt das Altformat.
 */
describe("ADR-0155 §2: Einmalwahl im Vertrag (EPIC-P117 T117.2)", () => {
  const KEINE_FAEHIGKEIT = "dummy kann das Modell nicht für einen einzelnen Zug wählen.";
  const UNGUELTIG = "Die Modell-ID ist ungültig — leer, länger als 200 Zeichen oder mit Steuerzeichen.";
  const restart = (): HarnessFeatures => basicFeatures({ turnModel: "restart" });

  it("Altformat: ohne model unverändert, mit model nur mit Fähigkeit", () => {
    const alt = SteerInput.prompt("weiter");
    expect(alt).toStrictEqual({ kind: "prompt", text: "weiter" });
    expect(JSON.stringify(alt)).toBe('{"kind":"prompt","text":"weiter"}');
    // Ein Client ohne Wahl gibt `undefined` weiter — auch dann entsteht kein Schlüssel.
    expect(JSON.stringify(SteerInput.prompt("weiter", undefined))).toBe('{"kind":"prompt","text":"weiter"}');
    expect(refuseSteer(basicFeatures(), "dummy", alt)).toBeNull();
    expect(refuseSteer(restart(), "dummy", alt)).toBeNull();
    expect(refuseSteer(basicFeatures(), "dummy", { kind: "prompt", text: "weiter" })).toBeNull();
    // Mit model ist es eine Einmalwahl — und die braucht die Fähigkeit.
    expect(refuseSteer(basicFeatures(), "dummy", SteerInput.prompt("weiter", "opus"))).toBe(KEINE_FAEHIGKEIT);
  });

  it("Die Factory trägt model erst, wenn eines übergeben wurde", () => {
    const gewaehlt: SteerInput = SteerInput.prompt("weiter", "opus");
    expect(JSON.stringify(gewaehlt)).toBe('{"kind":"prompt","text":"weiter","model":"opus"}');
  });

  it("Fehlende Fähigkeit (nicht gesetzt oder none) lehnt ab, restart lässt durch", () => {
    const gewaehlt = SteerInput.prompt("weiter", "opus");
    expect(refuseSteer(basicFeatures(), "dummy", gewaehlt)).toBe(KEINE_FAEHIGKEIT);
    expect(refuseSteer(basicFeatures({ turnModel: "none" }), "dummy", gewaehlt)).toBe(KEINE_FAEHIGKEIT);
    expect(refuseSteer(basicFeatures({ turnModel: "restart" }), "dummy", gewaehlt)).toBeNull();
    // `modelSwitch` allein belegt keine Einmalwahl (EPIC-P117 §3.2).
    expect(refuseSteer(basicFeatures({ modelChoice: "start", modelSwitch: true }), "dummy", gewaehlt)).toBe(KEINE_FAEHIGKEIT);
  });

  it("Leere Modell-ID wird abgelehnt", () => {
    expect(refuseSteer(restart(), "dummy", { kind: "prompt", text: "weiter", model: "" })).toBe(UNGUELTIG);
    expect(refuseSteer(restart(), "dummy", { kind: "prompt", text: "weiter", model: "   " })).toBe(UNGUELTIG);
  });

  it("Ungültige Modell-ID wird abgelehnt, 200 Zeichen und Umlaute nicht", () => {
    const choose = (model: string) => refuseSteer(restart(), "dummy", { kind: "prompt", text: "weiter", model });
    expect(choose("x".repeat(201))).toBe(UNGUELTIG);
    // Die Länge zählt die unveränderte ID — nur die Leere-Prüfung trimmt.
    expect(choose(` ${"x".repeat(200)}`)).toBe(UNGUELTIG);
    expect(choose("op\nus")).toBe(UNGUELTIG);
    expect(choose("op\u0000us")).toBe(UNGUELTIG);
    // Die Grenzen der Regel: Zeichencode < 0x20 oder 0x7f.
    expect(choose("op\u001fus")).toBe(UNGUELTIG);
    expect(choose("op\u007fus")).toBe(UNGUELTIG);
    expect(choose("op us")).toBeNull();
    expect(choose("op~us")).toBeNull();
    expect(choose("x".repeat(200))).toBeNull();
    expect(choose("größtes Mödell")).toBeNull();
  });
});
