/**
 * EPIC-P101 T101.4 / P112 T112.2 — Sperrklinke: Menge der Einträge, nicht nur Anzahl.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  checkArchRatchet,
  compareArchBaseline,
  compareSuppressions,
  compareViolationSets,
  countKnownViolations,
  parseSuppressions,
  violationKey,
  violationKeys,
} from "./check-arch-ratchet.mjs";

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("countKnownViolations", () => {
  it("zählt Array-Baseline", () => {
    expect(countKnownViolations([{ rule: { name: "a" } }, { rule: { name: "b" } }])).toBe(2);
  });

  it("zählt { violations }-Form", () => {
    expect(countKnownViolations({ violations: [{}, {}, {}] })).toBe(3);
  });

  it("leerer String ist 0", () => {
    expect(countKnownViolations("")).toBe(0);
  });
});

describe("violationKeys / compareViolationSets", () => {
  it("bildet Schlüssel aus from, to, rule", () => {
    expect(
      violationKey({ from: "a.ts", to: "b.ts", rule: { name: "features-isoliert" } }),
    ).toBe("a.ts\0b.ts\0features-isoliert");
  });

  it("OK wenn Vergleichs-Ref noch keine Baseline hat", () => {
    const r = compareViolationSets({ currentKeys: new Set(["a"]), baseKeys: null, ref: "origin/main" });
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/Erst-Einführung/);
  });

  it("ROT wenn ein Verstoß gegen einen neuen getauscht wird (gleiche Anzahl)", () => {
    const base = violationKeys([
      { from: "old.ts", to: "x.ts", rule: { name: "features-isoliert" } },
    ]);
    const current = violationKeys([
      { from: "neu.ts", to: "x.ts", rule: { name: "features-isoliert" } },
    ]);
    const r = compareViolationSets({ currentKeys: current, baseKeys: base });
    expect(r.ok).toBe(false);
    expect(r.added).toHaveLength(1);
    expect(r.detail).toMatch(/neue Einträge/);
  });

  it("OK wenn nur Einträge einer brandneuen Regel dazukommen", () => {
    const base = violationKeys([
      { from: "a.ts", to: "b.ts", rule: { name: "features-isoliert" } },
    ]);
    const current = violationKeys([
      { from: "a.ts", to: "b.ts", rule: { name: "features-isoliert" } },
      { from: "c.ts", to: "node:fs", rule: { name: "application-ohne-io" } },
    ]);
    const r = compareViolationSets({ currentKeys: current, baseKeys: base });
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/neue Regel/);
  });

  it("OK wenn Baseline schrumpft", () => {
    const base = new Set(["a\0b\0r", "c\0d\0r"]);
    const current = new Set(["a\0b\0r"]);
    const r = compareViolationSets({ currentKeys: current, baseKeys: base });
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/geschrumpft/);
  });

  it("OK wenn unverändert", () => {
    const keys = new Set(["a\0b\0r"]);
    const r = compareViolationSets({ currentKeys: keys, baseKeys: keys });
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/unverändert/);
  });
});

describe("compareArchBaseline (Anzahl, Rückwärts)", () => {
  it("ROT wenn Baseline wächst", () => {
    const r = compareArchBaseline({ current: 530, base: 528, ref: "origin/main" });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/wuchs/);
  });
});

describe("compareSuppressions", () => {
  it("ROT wenn count je Datei/Regel steigt", () => {
    const base = parseSuppressions({
      "a.ts": { "no-restricted-imports": { count: 1 } },
    });
    const current = parseSuppressions({
      "a.ts": { "no-restricted-imports": { count: 2 } },
    });
    const r = compareSuppressions({ current, base });
    expect(r.ok).toBe(false);
    expect(r.grown.length).toBe(1);
  });

  it("OK wenn neues Datei/Regel-Paar dazukommt (Startbaseline T112.4)", () => {
    const base = parseSuppressions({});
    const current = parseSuppressions({
      "neu.ts": { "no-restricted-syntax": { count: 1 } },
    });
    expect(compareSuppressions({ current, base }).ok).toBe(true);
  });

  it("OK wenn Eintrag verschwindet", () => {
    const base = parseSuppressions({
      "a.ts": { "no-restricted-imports": { count: 1 } },
    });
    const current = parseSuppressions({});
    expect(compareSuppressions({ current, base }).ok).toBe(true);
  });
});

describe("checkArchRatchet", () => {
  it("ROT gegen einen Ref mit anderer Menge gleicher Größe", () => {
    const root = mkdtempSync(join(tmpdir(), "arch-ratchet-"));
    dirs.push(root);
    writeFileSync(
      join(root, "base.json"),
      JSON.stringify([{ from: "neu.ts", to: "x", rule: { name: "r" } }]),
    );
    writeFileSync(join(root, "eslint-suppressions.json"), "{}");
    const files = {
      "fake/main:base.json": JSON.stringify([{ from: "alt.ts", to: "x", rule: { name: "r" } }]),
      "fake/main:eslint-suppressions.json": "{}",
    };
    const execFile = (_cmd, args) => {
      const raw = files[args[1]];
      if (raw == null) {
        throw Object.assign(new Error("missing"), { status: 128, stderr: "fatal: path" });
      }
      return raw;
    };
    const r = checkArchRatchet({ root, rel: "base.json", ref: "fake/main", execFile });
    expect(r.ok).toBe(false);
    expect(r.violations.added.length).toBe(1);
  });

  it("OK wenn git show die Datei auf dem Ref nicht findet", () => {
    const root = mkdtempSync(join(tmpdir(), "arch-ratchet-"));
    dirs.push(root);
    writeFileSync(join(root, "base.json"), JSON.stringify([{ from: "a", to: "b", rule: { name: "r" } }]));
    writeFileSync(join(root, "eslint-suppressions.json"), "{}");
    const execFile = () => {
      throw Object.assign(new Error("git show failed"), {
        status: 128,
        stderr: "fatal: path 'base.json' exists on disk, but not in 'origin/main'",
      });
    };
    const r = checkArchRatchet({ root, rel: "base.json", ref: "origin/main", execFile });
    expect(r.ok).toBe(true);
    expect(r.base).toBe(null);
  });
});
