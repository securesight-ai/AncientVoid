import { describe, expect, it } from "vitest";
import { runtimeDisplay } from "../../../src/features/chat/domain/runtime.ts";

describe("chat: Betriebsziele und Warteschätzung", () => {
  it("zeigt nur nachweislich betriebsbereite Modelle und rechnet frühere Zugdauern live ein", () => {
    const display = runtimeDisplay(
      [
        { id: "freehand", label: "FreeHand", models: [{ id: "qwen", label: "Qwen" }], defaultModel: null, modelSwitch: true },
        { id: "claude-lokal", label: "Claude lokal", models: [{ id: "klein", startupMs: 10_000 }, { id: "ohne-messung" }], defaultModel: null, modelSwitch: true },
      ],
      {
        sessions: [{ adapter: "claude-lokal", status: "working" }, { adapter: "freehand", status: "working" }],
        startups: [{ adapter: "claude-lokal", engine: "klein-engine", model: "klein", turns: 4, medianMs: 7000 }],
        metrics: [
          { adapter: "claude-lokal", model: "klein", turns: 8, medianMs: 5000 },
          { adapter: "freehand", model: null, turns: 2, medianMs: 2000 },
        ],
        serverTime: "2026-12-28T10:00:00Z",
      },
      "freehand",
      "qwen",
    );
    expect(display.label).toBe("FreeHand · Qwen");
    expect(display.targets.map((target) => target.id)).toEqual(["claude-lokal/klein", "claude-lokal/ohne-messung"]);
    expect(display.targets.find((target) => target.id === "claude-lokal/klein")?.startupMs).toBe(7_000);
    expect(display.targets.find((target) => target.id === "claude-lokal/klein")?.estimateMs).toBe(12_000);
    expect(display.targets.find((target) => target.id === "claude-lokal/ohne-messung")?.estimateMs).toBe(5_000);
  });
});
