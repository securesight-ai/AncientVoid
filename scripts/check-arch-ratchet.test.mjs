/**
 * EPIC-P112 T112.110 — Sperrklinke: die Baseline-Dateien dürfen nicht wieder auftauchen.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GONE, checkBaselinesGone } from "./check-arch-ratchet.mjs";

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "ratchet-"));
  dirs.push(d);
  return d;
};

describe("checkBaselinesGone", () => {
  it("grün, wenn keine der Dateien existiert", () => {
    const r = checkBaselinesGone({ root: tmp() });
    expect(r.ok).toBe(true);
    expect(r.present).toEqual([]);
  });

  it.each(GONE)("rot, sobald %s wieder da ist", (rel) => {
    const root = tmp();
    writeFileSync(join(root, rel), "[]\n");
    const r = checkBaselinesGone({ root });
    expect(r.ok).toBe(false);
    expect(r.present).toEqual([rel]);
    expect(r.detail).toContain(rel);
  });

  it("das Repo selbst hat keine Baseline-Datei", () => {
    expect(checkBaselinesGone().ok).toBe(true);
  });
});
