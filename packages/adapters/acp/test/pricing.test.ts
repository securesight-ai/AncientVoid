import { describe, expect, it } from "vitest";
import { chmodSync } from "node:fs";
import { waitFor } from "@ancientvoid/adapter-testkit";
import { createAdapter } from "../src/index.ts";
import { priceFor, turnCostUsd, type ModelPrice } from "../src/pricing.ts";
import { agent, context } from "./adapter.support.ts";

chmodSync(agent, 0o755);

const flash: ModelPrice = { input: 0.15, output: 0.6, cacheRead: 0.003, peak: { factor: 2, hoursUtc: [[1, 4], [6, 10]] } };

describe("Token-Abrechnung (ACP, Provider ohne Kontingent)", () => {
  it("priceFor: längster Teilstring gewinnt, * ist Rückfall, ohne Treffer null", () => {
    const table = { "deepseek-v4": { input: 1, output: 2 }, "deepseek-v4-pro": { input: 3, output: 4 }, "*": { input: 9, output: 9 } };
    expect(priceFor(table, '["deepseek-official","deepseek-v4-pro"]')?.input).toBe(3);
    expect(priceFor(table, "DeepSeek-V4-Flash")?.input).toBe(1);
    expect(priceFor(table, "glm-5.4")?.input).toBe(9);
    expect(priceFor(table, undefined)?.input).toBe(9);
    expect(priceFor({ a: { input: 1, output: 1 } }, "b")).toBeNull();
  });

  it("turnCostUsd: Cache-Lesen billiger, Spitzenzeit doppelt nur Mo–Fr in den UTC-Stunden, ohne Token/Preis null", () => {
    const off = new Date("2026-12-22T12:00:00Z"); // Dienstag
    expect(turnCostUsd(flash, { input: 1_000_000, output: 1_000_000, cacheRead: 1_000_000 }, off)).toBeCloseTo(0.15 + 0.6 + 0.003, 9);
    expect(turnCostUsd(flash, { input: 1_000_000 }, new Date("2026-12-22T07:00:00Z"))).toBeCloseTo(0.3, 9);
    expect(turnCostUsd(flash, { input: 1_000_000 }, new Date("2026-12-20T07:00:00Z"))).toBeCloseTo(0.15, 9); // Sonntag
    expect(turnCostUsd(flash, {}, off)).toBeNull();
    expect(turnCostUsd(null, { input: 5 }, off)).toBeNull();
  });

  it("ein Zug trägt costUsd (geschätzt) samt Cache- und Denk-Token; ohne pricing bleibt cost aus", async () => {
    const pricing = { "*": { input: 1, output: 2, cacheRead: 0.1 } };
    expect(createAdapter({ command: [agent], pricing }).capabilities().cost).toBe(true);
    expect(createAdapter({ command: [agent] }).capabilities().cost).toBe(false);
    for (const priced of [true, false]) {
      const turns: string[] = [];
      const ctx = context({ turns });
      await createAdapter({ command: [agent], label: "fake", ...(priced ? { pricing } : {}) }).start({ adapter: "acp", project: process.cwd(), prompt: "MIT_CACHE" }, ctx);
      await waitFor(() => turns.includes("idle"));
      const end = ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.turn_end");
      if (priced) {
        expect(end?.costUsd).toBeCloseTo((30 * 1 + 50 * 0.1 + 20 * 2) / 1_000_000, 12);
        expect(end?.costSource).toBe("estimated");
      } else expect(end?.costUsd).toBeUndefined();
    }
  });
});
