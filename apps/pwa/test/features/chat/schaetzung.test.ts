import { describe, expect, it } from "vitest";
import { grundlage, schaetzung } from "../../../src/features/chat/domain/schaetzung.ts";
import type { VerdichtungsMitte } from "@ancientvoid/contracts";

const basis: VerdichtungsMitte[] = [
  { adapter: "pi", model: "deepseek-v4.1", medianSeconds: 1200, laufen: 23 },
  { adapter: "pi", model: "qwen4", medianSeconds: 80, laufen: 9 },
  { adapter: "claude", model: "qwen4", medianSeconds: 240, laufen: 5 },
  { adapter: "freehand", model: "lokal", medianSeconds: 85, laufen: 2 },
];

describe("Schätzung der Zusammenfassung", () => {
  it("nimmt dieselbe Kombination aus Adapter und Modell", () => {
    expect(grundlage(basis, "pi", "deepseek-v4.1")).toBe(1200);
  });

  it("weicht auf dasselbe Modell in einem anderen Adapter aus", () => {
    expect(grundlage(basis, "codex", "qwen4")).toBe(80);
  });

  it("lehnt ab, wenn zu wenige Läufe dahinterstehen — oder gar kein Modell bekannt ist", () => {
    expect(grundlage(basis, "freehand", "lokal")).toBeNull();
    expect(grundlage(basis, "pi", "")).toBeNull();
    expect(grundlage([], "pi", "qwen4")).toBeNull();
  });

  it("sagt „noch ca.“ in derselben Glättung wie die vergangene Zeit", () => {
    expect(schaetzung(1200, 60)).toEqual({ key: "chat.status_still_minutes", n: 19 });
    expect(schaetzung(80, 55)).toEqual({ key: "chat.status_still_seconds", n: 30 });
    expect(schaetzung(80, 78)).toEqual({ key: "chat.status_still_seconds", n: 10 });
  });

  it("sagt „länger als üblich“, ohne eine neue Zahl zu erfinden", () => {
    expect(schaetzung(80, 140)).toEqual({ key: "chat.status_over", n: null });
    expect(schaetzung(80, 80)).toEqual({ key: "chat.status_over", n: null });
  });

  it("sagt nichts, wenn keine Grundlage gemessen ist", () => {
    expect(schaetzung(null, 300)).toBeNull();
  });
});
