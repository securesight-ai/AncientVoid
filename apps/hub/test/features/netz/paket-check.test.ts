import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { createPaketCheck } from "../../../src/features/netz/infrastructure/paket-check.ts";

it("prüft nur öffentliche Pakete, behält Befunde bei Fehler und respektiert Aus über Neustart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "paket-check-"));
  const lock = { packages: {
    "node_modules/public": { resolved: "https://registry.npmjs.org/public/-/public-1.0.0.tgz", version: "1.0.0", deprecated: "alt" },
    "node_modules/private": { resolved: "https://internal/private", version: "2.0.0" },
  }};
  const fragen = vi.fn(async (_body: string) => Response.json({ results: [{ vulns: [{ id: "GHSA-123" }] }] }));
  const melden = vi.fn();
  const erstellen = vi.fn(async () => 42);
  const erklaeren = vi.fn(async () => "Kurzfassung");
  const open = () => createPaketCheck({ dir, lock: () => lock, fragen, melden, modelle: async () => [], github: async () => erstellen, erklaeren });
  try {
    const check = open();
    expect(check.read().enabled).toBe(false);
    await check.run();
    expect(fragen).not.toHaveBeenCalled();
    await check.save({ enabled: true, stunde: 2, quelle: "osv", modell: "" });
    await check.run();
    await check.run();
    expect(fragen.mock.calls[0]![0]).not.toContain("private");
    expect(check.read().issues).toHaveLength(2);
    expect(melden).toHaveBeenCalledTimes(1);
    const [a,b] = check.read().issues;
    await check.save({ id: a!.id, seit: a!.seit, ja: false });
    expect(erstellen).not.toHaveBeenCalled();
    const ja = { id: b!.id, seit: b!.seit, ja: true };
    await Promise.all([check.save(ja), check.save(ja)]);
    expect(erstellen).toHaveBeenCalledExactlyOnceWith("npm: public@1.0.0 · GHSA-123");
    expect(open().read().issues.map(i => i.entscheidung)).toEqual(["nein", 42]);
    fragen.mockResolvedValueOnce(Response.json({ results: [] }));
    await check.run();
    expect(check.read().failed).toBe(true);
    expect(check.read().issues).toHaveLength(2);
    await check.save({ enabled: false });
    await open().run();
    expect(fragen).toHaveBeenCalledTimes(3);
    await check.save({ enabled: true });
    fragen.mockResolvedValueOnce(Response.json({ results: [{}] }));
    await check.run();
    expect(open().read().issues.map(i => i.hinweis)).toEqual(["deprecated"]);
    await check.save({ quelle: "lokal", modell: "test" });
    await check.tick(new Date(2026, 11, 29, 1));
    expect(erklaeren).not.toHaveBeenCalled();
    await check.tick(new Date(2026, 11, 29, 2));
    await open().tick(new Date(2026, 11, 29, 2, 15));
    expect(erklaeren).toHaveBeenCalledExactlyOnceWith("test", ["npm: public@1.0.0 · deprecated"]);
    expect(fragen).toHaveBeenCalledTimes(4);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("übernimmt kein altes automatisches Ja und sendet nach Verbindungsabbruch nicht erneut", async () => {
  const dir = mkdtempSync(join(tmpdir(), "paket-alt-"));
  const issue = { id: "x", seit: "2026-12-29", paket: "x@1", hinweis: "deprecated" };
  const erstellen = vi.fn(async () => { throw new Error("Timeout"); });
  const open = () => createPaketCheck({
    dir, lock: vi.fn(), fragen: vi.fn(), melden: vi.fn(), modelle: vi.fn(), erklaeren: vi.fn(), github: async () => erstellen,
  });
  try {
    writeFileSync(join(dir, "paket-check.json"), JSON.stringify({ enabled: true, checkedAt: null, failed: false, issues: [issue] }));
    expect(open().read().enabled).toBe(false);
    const ja = { id: issue.id, seit: issue.seit, ja: true };
    await open().save({ ...ja, seit: "veraltet" });
    expect(erstellen).not.toHaveBeenCalled();
    await expect(open().save(ja)).rejects.toThrow("Timeout");
    await open().save(ja);
    expect(open().read().issues[0]?.entscheidung).toBe("unklar");
    expect(erstellen).toHaveBeenCalledTimes(1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
