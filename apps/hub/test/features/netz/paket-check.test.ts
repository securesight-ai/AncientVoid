import { mkdtempSync, rmSync } from "node:fs";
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
  const open = () => createPaketCheck({ dir, lock: () => lock, fragen, melden });
  try {
    const check = open();
    expect(check.read().enabled).toBe(true);
    await check.run();
    await check.run();
    expect(fragen.mock.calls[0]![0]).not.toContain("private");
    expect(check.read().issues).toHaveLength(2);
    expect(melden).toHaveBeenCalledTimes(1);
    fragen.mockResolvedValueOnce(Response.json({ results: [] }));
    await check.run();
    expect(check.read().failed).toBe(true);
    expect(check.read().issues).toHaveLength(2);
    check.save(false);
    await open().run();
    expect(fragen).toHaveBeenCalledTimes(3);
    check.save(true);
    fragen.mockResolvedValueOnce(Response.json({ results: [{}] }));
    await check.run();
    expect(open().read().issues.map(i => i.hinweis)).toEqual(["deprecated"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
