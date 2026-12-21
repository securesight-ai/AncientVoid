import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { standIn } from "./stand-in.ts";

/**
 * BUG-0433: Die Specs lesen die Zustandsdatei der Attrappe, während der Hub in ihr schreibt
 * (`open`, `call play`, `--daemon`), und der Ereignis-Strom der Attrappe tut es pausenlos.
 * Mit writeFileSync(STATE) stand zwischen Leeren und Schreiben eine leere Datei — in
 * `media-mini.spec.ts` als „Unexpected end of JSON input" gesehen. Gemessen am 21.12.2026:
 * 182 ungültige von 1,6 Mio Lesungen bei 400 Schreibvorgängen; mit atomarem Umbenennen 0.
 */
describe("cliamp-Attrappe: Zustandsdatei", () => {
  let dir = "";

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("ist gültiges JSON, während Schreiber sie neu schreiben (BUG-0433)", async () => {
    dir = mkdtempSync(join(tmpdir(), "ancientvoid-cliamp-standin-"));
    const state = join(dir, "cliamp-state.json");
    writeFileSync(state, JSON.stringify({ state: "stopped", queue: [], devices: [{ name: "Attrappe" }], caps: ["toggle"] }));
    // Schreiber in Wellen: gleichzeitige `toggle` lesen fast alle denselben Wert und schreiben
    // denselben nächsten — beobachtbar wäre nur ein Bruchteil der Schreibvorgänge.
    const writers: ReturnType<typeof spawn>[] = [];
    let changes = 0;
    let invalid = 0;
    let last = readFileSync(state, "utf8");
    let nextWriter = 0;
    const deadline = Date.now() + 10_000;
    while (changes < 30 && Date.now() < deadline) {
      if (writers.length < 30 && Date.now() >= nextWriter) {
        writers.push(spawn(standIn("cliamp"), ["remote", "call", "toggle"], { env: { ...process.env, AV_CLIAMP_STATE: state }, stdio: "ignore" }));
        nextWriter = Date.now() + 25;
      }
      await new Promise((resolve) => setTimeout(resolve, 0)); // die Schreiber kommen zum Zug
      for (let i = 0; i < 1000; i += 1) {
        let raw: string;
        try {
          raw = readFileSync(state, "utf8");
        } catch {
          invalid += 1; // fehlende Datei ist genauso ein Riss wie eine leere
          continue;
        }
        if (raw !== last) {
          changes += 1;
          last = raw;
        }
        try {
          JSON.parse(raw);
        } catch {
          invalid += 1;
        }
      }
    }
    for (const writer of writers) writer.kill();
    expect(changes, "ohne beobachtete Schreibvorgänge misst dieser Test nichts").toBeGreaterThanOrEqual(15);
    expect(invalid, "ungültige Lesungen (leer, halb oder fehlend) während des Neuschreibens").toBe(0);
  }, 20_000);
});
