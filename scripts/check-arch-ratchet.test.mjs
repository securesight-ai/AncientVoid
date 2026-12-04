/**
 * EPIC-P101 T101.4 — Sperrklinke: Baseline darf sinken, nie steigen.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  checkArchRatchet,
  compareArchBaseline,
  countKnownViolations,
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

describe("compareArchBaseline", () => {
  it("OK wenn Vergleichs-Ref noch keine Baseline hat", () => {
    const r = compareArchBaseline({ current: 528, base: null, ref: "origin/main" });
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/Erst-Einführung/);
  });

  it("ROT wenn Baseline wächst", () => {
    const r = compareArchBaseline({ current: 530, base: 528, ref: "origin/main" });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/wuchs/);
  });

  it("OK wenn Baseline schrumpft", () => {
    const r = compareArchBaseline({ current: 500, base: 528 });
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/geschrumpft/);
  });

  it("OK wenn unverändert", () => {
    const r = compareArchBaseline({ current: 528, base: 528 });
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/unverändert/);
  });
});

describe("checkArchRatchet", () => {
  it("ROT gegen einen Ref mit kleinerer Baseline", () => {
    const root = mkdtempSync(join(tmpdir(), "arch-ratchet-"));
    dirs.push(root);
    writeFileSync(join(root, "base.json"), JSON.stringify([{ a: 1 }, { a: 2 }, { a: 3 }]));
    const execFile = (_cmd, args) => {
      const spec = args[1]; // ref:path
      expect(spec).toBe("fake/main:base.json");
      return JSON.stringify([{ a: 1 }]);
    };
    const r = checkArchRatchet({ root, rel: "base.json", ref: "fake/main", execFile });
    expect(r.ok).toBe(false);
    expect(r.current).toBe(3);
    expect(r.base).toBe(1);
  });

  it("OK wenn git show die Datei auf dem Ref nicht findet", () => {
    const root = mkdtempSync(join(tmpdir(), "arch-ratchet-"));
    dirs.push(root);
    writeFileSync(join(root, "base.json"), JSON.stringify([{ a: 1 }]));
    const err = Object.assign(new Error("git show failed"), {
      status: 128,
      stderr: "fatal: path 'base.json' exists on disk, but not in 'origin/main'",
    });
    const execFile = () => {
      throw err;
    };
    const r = checkArchRatchet({ root, rel: "base.json", ref: "origin/main", execFile });
    expect(r.ok).toBe(true);
    expect(r.base).toBe(null);
  });
});
