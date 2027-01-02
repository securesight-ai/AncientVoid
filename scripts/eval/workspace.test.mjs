import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { gate, snapshotWorkspace } from "./workspace.mjs";

const dirs = [];
function project(scripts) {
  const directory = mkdtempSync(join(tmpdir(), "av-gate-"));
  dirs.push(directory);
  writeFileSync(join(directory, "package.json"), JSON.stringify({ name: "gate-probe", scripts }));
  return directory;
}
afterEach(() => {
  for (const directory of dirs.splice(0)) rmSync(directory, { recursive: true, force: true });
});

describe("gate — Lint und Typecheck sind ein Urteil, kein Absturz (EPIC-P114 T114.6)", () => {
  it("Exit 0 besteht; jeder andere Exit-Code des Werkzeugs ist ein nicht bestandenes Gate mit Ausgabe", async () => {
    const directory = project({
      ok: "node -e \"console.log('sauber')\"",
      eins: "node -e \"console.error('Lint-Fehler'); process.exit(1)\"",
      // tsc 6 endet mit Exit 2, wenn es Typfehler meldet.
      zwei: "node -e \"console.error('Typfehler TS2339'); process.exit(2)\"",
    });
    expect(await gate(directory, "ok")).toEqual({ ok: true, output: "" });
    expect(await gate(directory, "eins")).toMatchObject({ ok: false });
    expect(await gate(directory, "zwei")).toMatchObject({ ok: false, output: expect.stringContaining("Typfehler TS2339") });
  });

  it("ein Zeitlimit ist kein Urteil: Das Gate bricht ab, statt stille rot oder grün zu sein", async () => {
    const directory = project({ haengt: "node -e \"setTimeout(() => {}, 10000)\"" });
    await expect(gate(directory, "haengt", 500)).rejects.toThrow();
  });
});

describe("snapshotWorkspace — jede Arbeitskopie ist ein eigenes, sauberes Repo", () => {
  it("ein Pre-Commit-Hook aus der globalen Git-Konfiguration hält den Startcommit nicht auf (BUG-0530)", async () => {
    // Gitleaks in ~/.config/git/config gab im leeren Repo stumm Exit 1 — damit scheiterte jeder Messlauf am ersten Commit.
    const directory = mkdtempSync(join(tmpdir(), "eval-ws-"));
    const config = mkdtempSync(join(tmpdir(), "eval-gitconf-"));
    writeFileSync(join(config, "config"), '[hook "blocker"]\n\tevent = pre-commit\n\tcommand = /bin/false\n');
    writeFileSync(join(directory, "a.txt"), "x");
    const before = process.env.GIT_CONFIG_GLOBAL;
    process.env.GIT_CONFIG_GLOBAL = join(config, "config");
    try {
      await snapshotWorkspace(directory);
    } finally {
      if (before === undefined) delete process.env.GIT_CONFIG_GLOBAL;
      else process.env.GIT_CONFIG_GLOBAL = before;
      rmSync(directory, { recursive: true, force: true });
      rmSync(config, { recursive: true, force: true });
    }
  });
});
