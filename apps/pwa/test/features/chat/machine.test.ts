import { describe, expect, it, vi } from "vitest";
import type { ChatEnginesView } from "@ancientvoid/contracts";
import { interruptedBySwitch, reachableTargets, startingEngine } from "../../../src/features/chat/domain/machine.ts";
import { createChatMachinePort } from "../../../src/features/chat/infrastructure/machine-api.ts";
import type { Http } from "../../../src/shared/session/http.ts";

/** ADR-0199: die lokalen Modelle dieses Rechners; Qwen 4 läuft. */
const view: ChatEnginesView = {
  adapters: ["freehand", "pi"],
  engines: [
    { id: "qwen38", label: "Qwen 3.8", state: "off", usualMs: 51_000, models: { pi: "strata/qwen3.8" } },
    { id: "q4", label: "Qwen 4", state: "running", usualMs: 141_000, models: { pi: "paiton/q4pide" } },
    { id: "deepseek", label: "DeepSeek", state: "off", usualMs: null, models: { pi: "abyss/deepseek" } },
  ],
};
const target = (adapter: string, model: string | null) => ({ adapter, model });

describe("Modellwechsel im Chat (ADR-0199)", () => {
  it("bietet von den lokalen Modellen nur das laufende an; alles andere bleibt stehen", () => {
    const targets = [target("pi", "strata/qwen3.8"), target("pi", "paiton/q4pide"), target("pi", "paiton/qwen4"), target("pi", "abyss/altes-modell"), target("pi", "openrouter/x"), target("claude", "opus"), target("freehand", "strata/qwen3.8"), target("pi", null)];
    expect(reachableTargets(targets, view).map((t) => `${t.adapter}:${t.model}`)).toEqual(["pi:paiton/q4pide", "pi:openrouter/x", "claude:opus", "freehand:strata/qwen3.8", "pi:null"]);
  });

  it("ohne Auskunft vom Hub bleibt jedes Ziel wählbar", () => {
    const targets = [target("pi", "strata/qwen3.8")];
    expect(reachableTargets(targets, null)).toEqual(targets);
    expect(reachableTargets(targets, { adapters: [], engines: [] })).toEqual(targets);
  });

  it("zählt die anderen Gespräche, denen der Wechsel das Modell nimmt", () => {
    const s = (id: string, adapter: string | null, status: string) => ({ id, adapter, status });
    expect(interruptedBySwitch(view, [s("ich", "freehand", "working"), s("a", "pi", "working"), s("b", "pi", "idle"), s("c", "claude", "working"), s("d", null, "working")], "ich")).toBe(1);
  });

  it("nennt das startende Modell", () => {
    expect(startingEngine(view)).toBeNull();
    expect(startingEngine(null)).toBeNull();
    expect(startingEngine({ ...view, engines: view.engines.map((e) => (e.id === "q4" ? { ...e, state: "starting" as const } : e)) })?.label).toBe("Qwen 4");
  });

  it("ein alter Hub ohne diese Route bietet nichts an; eine Ablehnung bringt ihren Grund mit", async () => {
    const api = vi.fn(async (): Promise<never> => { throw new Error("Es startet gerade schon ein Modell."); });
    const port = createChatMachinePort({ api } as unknown as Http);
    expect(await port.load()).toBeNull();
    expect(await port.start("q4")).toEqual({ ok: false, detail: "Es startet gerade schon ein Modell." });
    expect(api).toHaveBeenLastCalledWith("/api/chat/engines/q4/start", expect.objectContaining({ method: "POST" }));
  });
});
