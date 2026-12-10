import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { fileURLToPath, URL } from "node:url";

/** BUG-0371: Der K8-Messlauf ist .mjs und damit außerhalb des Typecheck. Dass er Klassen aus
 * `packages/core` holt, die dort nicht mehr liegen, merkte erst der Nightly (Job `k8`). Die
 * Startprobe fährt den Stapel mit zwei Sessions und ohne Messfenster: Imports, Bindungen,
 * Adapter-Kind, EventStore und sauberes Ende — kein Urteil über die Wanduhr, das bleibt dem
 * Nightly (`npm run loadtest`). */
describe("K8-Messlauf (BUG-0371)", () => {
  it("baut den Stapel auf und endet sauber", () => {
    const run = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("./loadtest.mjs", import.meta.url)), "--sessions", "2", "--rate", "10", "--seconds", "0"],
      { encoding: "utf8", timeout: 12_000 },
    );
    expect(run.stderr, run.stderr).toBe("");
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain("K8 PASSED");
  });
});
