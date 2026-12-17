/**
 * EPIC-P106 T106.2 — Riegel 5: Routen-Snapshot. Jede Route, die der Hub registriert, als `METHOD /pfad`,
 * sortiert, über die echte Composition (`wireHub`): Was beim Umzug eines Moduls aus `packages/core` an
 * Verdrahtung verloren geht, fehlt hier. `fixtures/route-inventory.txt` ist Wächter-Datei (CODEOWNERS).
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { stopAll } from "../src/composition/lifecycle.ts";
import { wireHub } from "../src/composition/hub.ts";

const snapshot = fileURLToPath(new URL("./fixtures/route-inventory.txt", import.meta.url));
/** Die nachgebauten CLIs der E2E-Suite: keine Cloud, kein echtes Programm. */
const standIn = (name: string) => fileURLToPath(new URL(`../../../e2e/support/bin/${name}`, import.meta.url));

/**
 * Eine Config, die jede optionale Verdrahtung einschaltet, die Routen registriert (PWA-Ordner vorhanden,
 * Medien und Player an), und sonst in das Temporärverzeichnis zeigt: kein Speicher, kein Index und kein
 * Programm dieses Rechners wird gelesen. Port ohne Bedeutung — der Hub wird nicht gestartet.
 */
async function writeConfig(dir: string): Promise<string> {
  await Promise.all([mkdir(join(dir, "pwa")), mkdir(join(dir, "projects"))]);
  await writeFile(join(dir, "pwa", "index.html"), "<!doctype html><title>Snapshot</title>");
  const config = {
    dataDir: join(dir, "data"),
    secretsFile: join(dir, "secrets.env"),
    accessWatch: { enabled: false, home: join(dir, "home") },
    broker: { configDir: join(dir, "broker"), socket: join(dir, "broker.sock") },
    workerRunner: "process",
    projectRoots: [join(dir, "projects")],
    autoResumeInterrupted: false,
    media: { ytDlp: standIn("yt-dlp") },
    player: { command: standIn("cliamp"), startDaemon: false },
    forge: { gitlab: { command: standIn("glab") } },
    server: { host: "127.0.0.1", port: 7399, pwaDir: join(dir, "pwa") },
    discovery: {
      claudeDir: join(dir, "claude"),
      claudeCommand: standIn("claude"),
      cursorUserDir: join(dir, "cursor"),
      opencodeDataDir: dir,
      piDir: join(dir, "pi-sessions"),
      ompDir: join(dir, "omp-sessions"),
      makiDir: join(dir, "maki-sessions"),
      codexDir: join(dir, "codex-sessions"),
      hermesDir: join(dir, "hermes-home"),
    },
    adapters: [],
    loops: [],
  };
  const path = join(dir, "hub.config.json");
  await writeFile(path, JSON.stringify(config, null, 2));
  return path;
}

describe("Routen-Inventar (EPIC-P106 T106.2)", () => {
  it("die Composition registriert genau die Routen des Snapshots", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-routes-"));
    const previous = { config: process.env.ANCIENTVOID_CONFIG, umask: process.umask() };
    process.env.ANCIENTVOID_CONFIG = await writeConfig(dir);
    try {
      const hub = await wireHub();
      try {
        await hub.app.ready();
        const expected = (await readFile(snapshot, "utf8")).split("\n").filter((line) => line.trim() !== "" && !line.startsWith("#"));
        expect(hub.app.routeInventory()).toEqual(expected);
      } finally {
        await stopAll(hub.shutdown);
      }
    } finally {
      if (previous.config === undefined) delete process.env.ANCIENTVOID_CONFIG;
      else process.env.ANCIENTVOID_CONFIG = previous.config;
      process.umask(previous.umask);
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  }, 60_000);
});
