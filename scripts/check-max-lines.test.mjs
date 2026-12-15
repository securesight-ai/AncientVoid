/**
 * EPIC-P101 T101.7 — max-lines Ausnahmeliste und Sperrklinke.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  checkMaxLines,
  compareMaxLines,
  countLines,
  isI18nTextPath,
  diHardLimitForPath,
  limitForPath,
  measureOverLimit,
  parseExceptions,
  serializeExceptions,
  writeExceptions,
} from "./check-max-lines.mjs";

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tempRoot() {
  const root = mkdtempSync(join(tmpdir(), "max-lines-"));
  dirs.push(root);
  return root;
}

/** @param {number} n */
function lines(n) {
  return `${"x\n".repeat(n)}`;
}

describe("helpers", () => {
  it("countLines matches trailing-newline files", () => {
    expect(countLines("")).toBe(0);
    expect(countLines("a")).toBe(1);
    expect(countLines("a\n")).toBe(1);
    expect(countLines("a\nb\n")).toBe(2);
  });

  it("limitForPath: 400 .ts / 300 .tsx", () => {
    expect(limitForPath("apps/hub/src/main.ts")).toBe(400);
    expect(limitForPath("apps/pwa/src/features/session/SessionTail.tsx")).toBe(300);
    expect(limitForPath("readme.md")).toBe(null);
  });

  it("D7 diHardLimitForPath: composition 150; main 200 nur mit Composition; legacy carve-out", () => {
    expect(diHardLimitForPath("apps/hub/src/composition/sessions.ts")).toBe(150);
    expect(diHardLimitForPath("apps/hub/src/composition/legacy.ts")).toBe(null);
    expect(diHardLimitForPath("apps/hub/src/main.ts")).toBe(null);
    expect(diHardLimitForPath("apps/hub/src/main.ts", { compositionExists: true })).toBe(200);
    expect(limitForPath("apps/hub/src/composition/x.ts")).toBe(150);
    expect(limitForPath("apps/hub/src/composition/legacy.ts")).toBe(400);
  });

  it("isI18nTextPath skips locale payloads, not runtime", () => {
    expect(isI18nTextPath("apps/pwa/src/shared/i18n/de/common.ts")).toBe(true);
    expect(isI18nTextPath("apps/pwa/src/shared/i18n/en.ts")).toBe(true);
    expect(isI18nTextPath("apps/pwa/src/features/session/i18n.ts")).toBe(true);
    expect(isI18nTextPath("apps/pwa/src/app/i18n.ts")).toBe(true);
    expect(isI18nTextPath("apps/pwa/src/features/session/presentation/i18n.ts")).toBe(false);
    expect(isI18nTextPath("apps/pwa/src/shared/i18n/index.ts")).toBe(false);
  });
});

describe("compareMaxLines", () => {
  it("OK bei Erst-Einführung ohne Ref-Stand", () => {
    const exceptions = new Map([["a.ts", 500]]);
    const r = compareMaxLines({
      over: [{ path: "a.ts", lines: 500, limit: 400 }],
      exceptions,
      refExceptions: null,
    });
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/Erst-Einführung/);
  });

  it("ROT wenn neue Datei über Limit ohne Ausnahme", () => {
    const r = compareMaxLines({
      over: [{ path: "neu.ts", lines: 401, limit: 400 }],
      exceptions: new Map(),
      refExceptions: new Map(),
    });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/neu\.ts/);
  });

  it("ROT wenn Ausnahme-Datei weiter wächst", () => {
    const r = compareMaxLines({
      over: [{ path: "a.ts", lines: 520, limit: 400 }],
      exceptions: new Map([["a.ts", 500]]),
      refExceptions: new Map([["a.ts", 500]]),
    });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/520 > eingefroren 500/);
  });

  it("ROT wenn Ausnahmeliste länger wird", () => {
    const r = compareMaxLines({
      over: [
        { path: "a.ts", lines: 500, limit: 400 },
        { path: "b.ts", lines: 500, limit: 400 },
      ],
      exceptions: new Map([
        ["a.ts", 500],
        ["b.ts", 500],
      ]),
      refExceptions: new Map([["a.ts", 500]]),
    });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/wuchs/);
  });

  it("OK wenn Liste schrumpft", () => {
    const r = compareMaxLines({
      over: [{ path: "a.ts", lines: 500, limit: 400 }],
      exceptions: new Map([["a.ts", 500]]),
      refExceptions: new Map([
        ["a.ts", 500],
        ["b.ts", 500],
      ]),
    });
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/geschrumpft/);
  });

  it("ROT wenn Ausnahmewert ≠ Ist (T112.2)", () => {
    const r = compareMaxLines({
      over: [{ path: "a.ts", lines: 480, limit: 400 }],
      exceptions: new Map([["a.ts", 500]]),
      refExceptions: new Map([["a.ts", 500]]),
      actualLines: new Map([["a.ts", 480]]),
      limits: new Map([["a.ts", 400]]),
    });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/500 ≠ Ist 480/);
  });

  it("ROT wenn ein Eintrag auf eine gelöschte Datei zeigt", () => {
    const r = compareMaxLines({
      over: [],
      exceptions: new Map([["weg.ts", 952]]),
      refExceptions: new Map([["weg.ts", 952]]),
      actualLines: new Map(),
      limits: new Map(),
    });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/Datei fehlt/);
  });
});

describe("checkMaxLines / writeExceptions", () => {
  it("schreibt und erkennt Fixture-Verstoß", () => {
    const root = tempRoot();
    mkdirSync(join(root, "apps", "hub", "src"), { recursive: true });
    writeFileSync(join(root, "apps", "hub", "src", "ok.ts"), lines(10));
    writeFileSync(join(root, "apps", "hub", "src", "big.ts"), lines(401));
    // i18n text must be ignored even if huge
    mkdirSync(join(root, "apps", "pwa", "src", "shared", "i18n", "de"), { recursive: true });
    writeFileSync(join(root, "apps", "pwa", "src", "shared", "i18n", "de", "common.ts"), lines(900));

    const over = measureOverLimit(root);
    expect(over.map((o) => o.path)).toEqual(["apps/hub/src/big.ts"]);

    writeExceptions({ root, rel: ".max-lines-exceptions.json" });
    const exceptions = parseExceptions(
      // re-read via serialize roundtrip
      serializeExceptions(new Map([["apps/hub/src/big.ts", 401]])),
    );
    expect(exceptions.get("apps/hub/src/big.ts")).toBe(401);

    const ok = checkMaxLines({
      root,
      rel: ".max-lines-exceptions.json",
      ref: "origin/main",
      execFile: () => {
        const err = Object.assign(new Error("missing"), {
          status: 128,
          stderr: "fatal: path '.max-lines-exceptions.json' does not exist in 'origin/main'",
        });
        throw err;
      },
    });
    expect(ok.ok).toBe(true);

    // new oversized file → rot
    writeFileSync(join(root, "apps", "hub", "src", "bigger.ts"), lines(450));
    const rot = checkMaxLines({
      root,
      rel: ".max-lines-exceptions.json",
      ref: "origin/main",
      execFile: () => {
        throw Object.assign(new Error("missing"), {
          status: 128,
          stderr: "fatal: path '.max-lines-exceptions.json' does not exist in 'origin/main'",
        });
      },
    });
    expect(rot.ok).toBe(false);
    expect(rot.detail).toMatch(/bigger\.ts/);
  });
});
