/**
 * EPIC-P112 T112.8 — check-messlauf-tag.
 */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { findMesslaufForKeys } from "./check-messlauf-tag.mjs";

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function rootWith(date, body) {
  const root = mkdtempSync(join(tmpdir(), "messlauf-tag-"));
  dirs.push(root);
  mkdirSync(join(root, "docs/messlauf"), { recursive: true });
  writeFileSync(join(root, "docs/messlauf", `${date}-probe.md`), body);
  return root;
}

describe("findMesslaufForKeys", () => {
  it("OK wenn Datei mit heutigem Datum die Keys nennt", () => {
    const root = rootWith("2026-12-12", "# Probe\n\nK7 und K8 lagen in der Toleranz.\n");
    expect(findMesslaufForKeys(root, "2026-12-12", "K7,K8").ok).toBe(true);
  });

  it("ROT ohne Datei für das Datum", () => {
    const root = rootWith("2026-12-11", "K7 K8\n");
    const r = findMesslaufForKeys(root, "2026-12-12", "K7,K8");
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/keine Messlauf-Datei/);
  });

  it("ROT wenn Keys fehlen", () => {
    const root = rootWith("2026-12-12", "nur K7 gemessen\n");
    const r = findMesslaufForKeys(root, "2026-12-12", "K7,K8");
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/nicht alle Keys/);
  });
});
