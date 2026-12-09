import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GATE_RULES, runGates, summarizeFindings } from "../../../../../packages/core/src/modules/mockups/gates/index.ts";

const wrap = (body: string): string =>
  body.trimStart().toLowerCase().startsWith("<!doctype")
    ? body
    : `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Test</title></head><body><main><h1>Titel</h1>${body}</main></body></html>`;

describe("Gate-Katalog v1", () => {
  it("hat mindestens 40 Regeln mit eindeutiger Kennung in drei Tiers", () => {
    expect(GATE_RULES.length).toBeGreaterThanOrEqual(40);
    expect(new Set(GATE_RULES.map((r) => r.id)).size).toBe(GATE_RULES.length);
    for (const t of ["floor", "reflex", "finish"]) expect(GATE_RULES.some((r) => r.tier === t)).toBe(true);
    for (const r of GATE_RULES) expect(r.id.startsWith(`${r.tier}.`)).toBe(true);
  });

  describe.each(GATE_RULES.map((r) => [r.id, r] as const))("%s", (_id, rule) => {
    it("löst im schlechten Beispiel aus", () => {
      expect(runGates(wrap(rule.bad)).some((f) => f.rule === rule.id)).toBe(true);
    });
    it("bleibt im guten Beispiel still", () => {
      expect(runGates(wrap(rule.good)).some((f) => f.rule === rule.id)).toBe(false);
    });
  });
});

describe("runGates", () => {
  it("ist deterministisch", () => {
    const html = wrap(`<img src="a.png"><p>98 %</p>`);
    expect(runGates(html)).toEqual(runGates(html));
  });

  it("Vorlagen-Screen hat keinen Floor-Befund", () => {
    const html = readFileSync(new URL("../../../../../docs/mockups/_template/screens/start.lo.html", import.meta.url), "utf8");
    expect(runGates(html).filter((f) => f.tier === "floor")).toEqual([]);
  });

  it("überstimmt Reflex nur mit Begründung, nie Floor", () => {
    const html = wrap(`<h3>Sprung</h3><img src="a.png">`);
    const f = runGates(html, { screen: "start", overrides: [{ rule: "reflex.heading-skip", reason: "Absicht: Unterkarte" }, { rule: "floor.img-alt", reason: "egal" }] });
    expect(f.find((x) => x.rule === "reflex.heading-skip")?.overridden?.reason).toBe("Absicht: Unterkarte");
    expect(f.find((x) => x.rule === "floor.img-alt")?.overridden).toBeUndefined();
    const s = summarizeFindings(f);
    expect(s.floorClean).toBe(false);
    expect(s.overridden).toBe(1);
  });

  it("Override gilt nur für den genannten Screen", () => {
    const html = wrap(`<h3>Sprung</h3>`);
    const f = runGates(html, { screen: "b", overrides: [{ rule: "reflex.heading-skip", reason: "x", screen: "a" }] });
    expect(f.find((x) => x.rule === "reflex.heading-skip")?.overridden).toBeUndefined();
  });

  it("Kontrast rechnet nach WCAG", () => {
    expect(runGates(wrap(`<style>p{color:#767676;background:#fff}</style>`)).some((f) => f.rule === "floor.contrast")).toBe(false);
    expect(runGates(wrap(`<style>p{color:#777;background:#fff}</style>`)).some((f) => f.rule === "floor.contrast")).toBe(true);
  });
});
