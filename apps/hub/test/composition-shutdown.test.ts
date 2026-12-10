/**
 * BUG-0374 — Stopp-Reihenfolge der echten Composition (`wireLegacy`): Die App schließt vor der
 * Datenbank. Am 10.12.2026 schloss der Hub die DB bei offenen Tail-Sockets; der Widerrufs-Check
 * (2 s) traf die geschlossene DB und beendete den Hub mit Exit 1.
 */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { stopAll } from "../src/composition/lifecycle.ts";
import { wireLegacy } from "../src/composition/legacy.ts";

/** Das Minimum, das `wireLegacy` aufbaut: alles im Temporärverzeichnis, nichts vom Rechner. */
async function writeConfig(dir: string): Promise<string> {
  await mkdir(join(dir, "projects"));
  const config = {
    dataDir: join(dir, "data"),
    secretsFile: join(dir, "secrets.env"),
    accessWatch: { enabled: false, home: join(dir, "home") },
    broker: { configDir: join(dir, "broker"), socket: join(dir, "broker.sock") },
    workerRunner: "process",
    projectRoots: [join(dir, "projects")],
    autoResumeInterrupted: false,
    adapters: [],
    loops: [],
    server: { host: "127.0.0.1", port: 0 },
  };
  const path = join(dir, "hub.config.json");
  await writeFile(path, JSON.stringify(config, null, 2));
  return path;
}

describe("Composition — Stopp-Reihenfolge (BUG-0374)", () => {
  it("stopAll schließt die App, bevor die Datenbank schließt", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-stopp-"));
    const previous = { config: process.env.ANCIENTVOID_CONFIG, umask: process.umask() };
    process.env.ANCIENTVOID_CONFIG = await writeConfig(dir);
    try {
      const hub = await wireLegacy();
      try {
        const reihenfolge = [...hub.shutdown].reverse().map((step) => step.name);
        expect(reihenfolge).toContain("http");
        expect(reihenfolge.indexOf("http")).toBeLessThan(reihenfolge.indexOf("db"));
      } finally {
        await stopAll(hub.shutdown);
      }
    } finally {
      if (previous.config === undefined) delete process.env.ANCIENTVOID_CONFIG;
      else process.env.ANCIENTVOID_CONFIG = previous.config;
      process.umask(previous.umask);
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
