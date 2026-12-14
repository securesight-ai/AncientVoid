import { describe, expect, it } from "vitest";
import type { LoopSpec } from "@ancientvoid/contracts";
import { harnessExtras } from "../../../src/features/new-session/application/start.ts";

describe("harnessExtras (BUG-0327)", () => {
  // Was das Start-Formular hält, nachdem ein Harness mit Modellwahl gewählt wurde: sein Default-Modell steht vorbefüllt.
  const filled = { modelChoice: true, model: "e2e/fake-model", skill: null, mode: "" };
  const loop: LoopSpec = { id: "fake-loop", mode: "ruhig", options: { line: "alpha" } };

  it("ohne Loop kommen Modell, Skill und Modus des Harness mit", () => {
    expect(harnessExtras(null, { ...filled, skill: { kind: "agent", name: "reviewer" }, mode: "auto" })).toEqual({
      model: "e2e/fake-model",
      args: { agent: "reviewer", permissionMode: "auto" },
    });
    // Ohne Modellwahl nimmt der Harness keins — und ohne Wahl bleibt der Körper leer.
    expect(harnessExtras(null, { modelChoice: false, model: "x", skill: null, mode: "" })).toEqual({});
    expect(harnessExtras(null, { ...filled, model: "  " })).toEqual({});
  });

  it("mit Loop kommt nichts vom verdeckten Adapter — er bestimmt Adapter, Modell und Modus selbst", () => {
    // Der Hub lehnt jeden Rest ab („loop:<id> kann beim Start kein Modell wählen.“, Modus, Agent).
    expect(harnessExtras(loop, { ...filled, skill: { kind: "skill", name: "factory" }, mode: "auto" })).toEqual({});
  });
});
