import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { once } from "node:events";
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

/**
 * BUG-0435: Der Ereignis-Strom `remote events` schreibt nur bei einer Zustandsänderung. Fällt sein
 * Leser weg (der Test-Hub), gibt es keinen Schreibversuch und damit keine gebrochene Pipe — der
 * Prozess lief weiter. Gemessen 550 Waisen in einem Worktree nach einem Tag Medien-E2E.
 */
describe("cliamp-Attrappe: Ereignis-Strom", () => {
  let dir = "";

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const lebt = (pid: number): boolean => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };

  it("endet, wenn sein Leser weg ist (BUG-0435)", async () => {
    dir = mkdtempSync(join(tmpdir(), "ancientvoid-cliamp-strom-"));
    const state = join(dir, "cliamp-state.json");
    writeFileSync(state, JSON.stringify({ state: "stopped", queue: [] }));
    // Ein Helfer spielt den Hub: Er startet den Strom und liest dessen Ausgabe.
    const helper = spawn(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        'import { spawn } from "node:child_process";\nconst child = spawn(process.argv[1], ["remote", "events"], { env: process.env, stdio: ["ignore", "pipe", "ignore"] });\nchild.stdout.resume();\nconsole.log(child.pid);\nsetInterval(() => undefined, 1000);',
        standIn("cliamp"),
      ],
      { env: { ...process.env, AV_CLIAMP_STATE: state }, stdio: ["ignore", "pipe", "ignore"] },
    );
    const [zeile] = await once(helper.stdout, "data");
    const pid = Number(zeile.toString().trim());
    await new Promise((resolve) => setTimeout(resolve, 300)); // der Strom läuft
    expect(lebt(pid), "der Strom muss erst einmal laufen").toBe(true);
    helper.kill("SIGKILL"); // der Hub stirbt hart — nichts bringt den Strom mehr zu Ende
    const deadline = Date.now() + 5000;
    while (lebt(pid) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
    if (lebt(pid)) process.kill(pid, "SIGKILL"); // im roten Fall kein zweiter Waisen
    expect(lebt(pid), "die Attrappe läuft nach dem Tod ihres Lesers weiter").toBe(false);
  }, 15_000);
});

/**
 * BUG-0437: Mit AV_CLIAMP_PROTO=3 antwortet dieselbe Attrappe wie cliamp 3.1.0 — die Gestalt nach
 * den Aufnahmen in apps/hub/test/fixtures/cliamp-v3 und docs/upgrading-ipc-v3.md (bjarneo/cliamp).
 * Die Spec media-hub-cliamp-3.spec.ts steht auf diesen Antworten.
 */
describe("cliamp-Attrappe: Protokoll 3", () => {
  let dir = "";

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const rufen = (state: string, ...args: string[]) =>
    spawnSync(standIn("cliamp"), args, { env: { ...process.env, AV_CLIAMP_STATE: state, AV_CLIAMP_PROTO: "3" }, encoding: "utf8" });
  /** Die Antwort als Form: was die Prüfungen unten lesen; der Rest bleibt unbenannt. */
  type Antwort = Record<string, unknown> & { player?: { state?: string }; track?: { title?: string; index?: number }; queue?: Record<string, unknown>; state?: Antwort; items?: unknown[] };
  const json = (out: { stdout: string }): Antwort => JSON.parse(out.stdout) as Antwort;

  it("antwortet in der Gestalt von cliamp 3.1.0 — Gruppen statt Umschlag, Fehler als JSON auf stderr, `open` spielt selbst", () => {
    dir = mkdtempSync(join(tmpdir(), "ancientvoid-cliamp-v3-"));
    const state = join(dir, "cliamp-state.json");
    expect(rufen(state, "--version").stdout.trim()).toBe("3.1.0-e2e");
    expect(rufen(state, "--daemon").status).toBe(0);
    const zustand = json(rufen(state, "remote", "state"));
    expect(Object.keys(zustand)).toEqual(["revision", "player", "track", "queue", "settings"]);
    expect(zustand.player).toEqual({ state: "stopped", position: 0, duration: 0, seekable: false, buffering: false, detached: false });
    expect(zustand.track).toBeNull();
    expect(Object.keys(zustand.queue!)).toEqual(["revision", "index", "length", "play_next", "shuffle", "repeat"]);
    expect(json(rufen(state, "remote", "capabilities"))).toMatchObject({ protocol: 3, mode: "headless", topics: ["state", "player", "queue", "settings", "job"] });
    // `cliamp://play?url=` ist `queue.add` mit play: geladen und spielend, nichts auf stdout.
    const offen = rufen(state, "open", "cliamp://play?url=https%3A%2F%2Fexample.com%2Fs.mp3");
    expect(offen.status).toBe(0);
    expect(offen.stdout).toBe("");
    expect(json(rufen(state, "remote", "state"))).toMatchObject({ player: { state: "playing" }, track: { title: expect.stringMatching(/^E2E Video/), index: 0 } });
    expect(json(rufen(state, "remote", "call", "player.pause")).state?.player?.state).toBe("paused");
    const seite = json(rufen(state, "remote", "call", "queue.list", "--params", JSON.stringify({ limit: 500 })));
    expect(seite).toMatchObject({ offset: 0, total: 1, index: 0, revision: 1 });
    expect(seite.items).toHaveLength(1);
    expect(seite.next_offset).toBeUndefined();
    // Ein Name aus Version 2 scheitert, wie cliamp es sagt — und ein v2-Thema ebenfalls.
    const alt = rufen(state, "remote", "call", "toggle");
    expect(alt.status).toBe(1);
    expect(JSON.parse(alt.stderr)).toEqual({ code: "unknown_method", message: 'unknown method "toggle": cliamp 3 uses player.toggle' });
    expect(rufen(state, "remote", "call", "queue.list", "--wait").status).toBe(2);
    const strom = rufen(state, "remote", "events", "runtime.state");
    expect(strom.status).toBe(1);
    expect(strom.stderr.trim()).toBe('unknown topic "runtime.state": cliamp 3 uses state');
  });

  it("der Strom beginnt mit den zurückgehaltenen Ereignissen je Thema — der ganze Zustand in jedem, wie cliamp 3 sie schickt", async () => {
    dir = mkdtempSync(join(tmpdir(), "ancientvoid-cliamp-v3-strom-"));
    const state = join(dir, "cliamp-state.json");
    writeFileSync(state, JSON.stringify({ state: "stopped", queue: [], devices: [{ name: "Attrappe" }] }));
    const kind = spawn(standIn("cliamp"), ["remote", "events", "state", "job"], { env: { ...process.env, AV_CLIAMP_STATE: state, AV_CLIAMP_PROTO: "3" }, stdio: ["ignore", "pipe", "ignore"] });
    let text = "";
    kind.stdout.on("data", (chunk: Buffer) => {
      text += chunk.toString();
    });
    const deadline = Date.now() + 5000;
    while (text.trim().split("\n").length < 2 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    kind.kill();
    const ereignisse = text.trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(ereignisse.map((e) => Object.keys(e))).toEqual([["version", "event", "seq", "time_ms", "retained", "data"], ["version", "event", "seq", "time_ms", "retained", "data"]]);
    expect(ereignisse.map((e) => [e.event, e.seq, e.retained])).toEqual([["state", 1, true], ["job", 2, true]]);
    expect((ereignisse[1]!.data as { player: { state: string } }).player.state).toBe("stopped");
  });
});
