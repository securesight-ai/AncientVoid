import { describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const exec = promisify(execFile);
const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

describe("registered external jobs through the real hubctl process", () => {
  it.each([0, 7])("reports start and terminal state for exit code %s", async code => {
    const states: string[] = [];
    const server = createServer((req, reply) => {
      let body = "";
      req.on("data", chunk => { body += String(chunk); });
      req.on("end", () => {
        expect(req.url).toBe("/api/sessions/test-session/activity");
        expect(req.headers.authorization).toBe("Bearer test-token");
        states.push((JSON.parse(body) as { state: string }).state);
        reply.setHeader("content-type", "application/json");
        reply.end('{"ok":true}');
      });
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    try {
      const result = await exec(process.execPath, [cli, "activity", "test-session", "gate", "run", "--", process.execPath, "-e", `if(process.env.ANCIENTVOID_TOKEN) process.exit(99); process.exit(${code})`], { env: { ...process.env, ANCIENTVOID_URL: `http://127.0.0.1:${port}`, ANCIENTVOID_TOKEN: "test-token" } }).then(() => 0, (err: { code: number }) => err.code);
      expect(result).toBe(code);
      expect(states).toEqual(["running", code === 0 ? "completed" : "failed"]);
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
  });

  it("mit --keep-token sieht der Innenbefehl das Zugang-Token (BUG-0325)", async () => {
    // Der Guard bleibt der Default: ohne das Wort sieht das Kind das Token nicht.
    // Wer seinen Innenkommandos den Zugang ausdrücklich gibt, tut es mit --keep-token —
    // sonst kann `hubctl activity … run -- hubctl …` nie antworten (401).
    const states: string[] = [];
    const server = createServer((req, reply) => {
      let body = "";
      req.on("data", chunk => { body += String(chunk); });
      req.on("end", () => {
        states.push((JSON.parse(body) as { state: string }).state);
        reply.setHeader("content-type", "application/json");
        reply.end('{"ok":true}');
      });
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    try {
      const result = await exec(process.execPath, [cli, "activity", "test-session", "gate", "run", "--keep-token", "--", process.execPath, "-e", "process.exit(process.env.ANCIENTVOID_TOKEN === \"test-token\" ? 0 : 99)"], { env: { ...process.env, ANCIENTVOID_URL: `http://127.0.0.1:${port}`, ANCIENTVOID_TOKEN: "test-token" } }).then(() => 0, (err: { code: number }) => err.code);
      expect(result).toBe(0);
      expect(states).toEqual(["running", "completed"]);
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
  });

  it("does not launch unregistered work when the hub refuses registration", async () => {
    const root = mkdtempSync(join(tmpdir(), "av-job-not-started-"));
    const marker = join(root, "ran");
    const server = createServer((_req, reply) => { reply.writeHead(422, { "content-type": "application/json" }); reply.end('{"error":"registration refused"}'); });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    try {
      const port = (server.address() as { port: number }).port;
      await expect(exec(process.execPath, [cli, "activity", "test-session", "gate", "run", "--", process.execPath, "-e", `require("node:fs").writeFileSync(${JSON.stringify(marker)}, "ran")`], { env: { ...process.env, ANCIENTVOID_URL: `http://127.0.0.1:${port}` } })).rejects.toThrow("registration refused");
      expect(existsSync(marker)).toBe(false);
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); rmSync(root, { recursive: true, force: true }); }
  });
});

/**
 * EPIC-P123 T123.8 / ADR-0164: Der Hub reicht jeder Session einen Zugang, der nur Meldungen ihrer eigenen
 * Arbeit trägt. hubctl meldet damit auch ohne Geräte-Token; der gemeldete Befehl sieht ihn nicht.
 */
describe("Zugang für Arbeits-Meldungen (ADR-0164)", () => {
  /** Ein Hub, der sich nur für die Zugangsköpfe der Meldungen interessiert. */
  async function meldungenSammeln(): Promise<{ server: Server; port: number; koepfe: (string | undefined)[] }> {
    const koepfe: (string | undefined)[] = [];
    const server = createServer((req, reply) => {
      req.on("data", () => undefined);
      req.on("end", () => {
        koepfe.push(req.headers.authorization);
        reply.setHeader("content-type", "application/json");
        reply.end('{"ok":true}');
      });
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    return { server, port: (server.address() as { port: number }).port, koepfe };
  }
  const schliessen = (server: Server): Promise<void> => new Promise<void>(resolve => server.close(() => resolve()));

  /** Die Umgebung einer Session, wie der Hub sie reicht: der Zugang für Meldungen, kein Geräte-Token. */
  const nurMeldungen = (port: number): NodeJS.ProcessEnv => ({ ...process.env, ANCIENTVOID_URL: `http://127.0.0.1:${port}`, ANCIENTVOID_TOKEN: "", ANCIENTVOID_ACTIVITY_TOKEN: "melder-token" });
  const ausgang = (lauf: Promise<{ stdout: string; stderr: string }>) => lauf.then(() => 0, (err: { code: number }) => err.code);
  const laufen = (args: string[], env: NodeJS.ProcessEnv) =>
    ausgang(exec(process.execPath, [cli, "activity", "s1", "gate", "run", ...args, "--", process.execPath, "-e", "process.exit(0)"], { env }));

  it("ohne ANCIENTVOID_TOKEN meldet hubctl mit ANCIENTVOID_ACTIVITY_TOKEN: Beginn und Ende", async () => {
    const hub = await meldungenSammeln();
    try {
      expect(await laufen([], nurMeldungen(hub.port))).toBe(0);
      expect(hub.koepfe).toEqual(["Bearer melder-token", "Bearer melder-token"]);
    } finally { await schliessen(hub.server); }
  });

  it("steht beides, gewinnt das Geräte-Token", async () => {
    const hub = await meldungenSammeln();
    try {
      expect(await laufen([], { ...nurMeldungen(hub.port), ANCIENTVOID_TOKEN: "geraet-token" })).toBe(0);
      expect(hub.koepfe).toEqual(["Bearer geraet-token", "Bearer geraet-token"]);
    } finally { await schliessen(hub.server); }
  });

  it("der gemeldete Befehl sieht den Zugang nicht (BUG-0325, wie das Geräte-Token)", async () => {
    const hub = await meldungenSammeln();
    try {
      const kind = 'process.exit(process.env.ANCIENTVOID_ACTIVITY_TOKEN ? 99 : 0)';
      const result = await ausgang(exec(process.execPath, [cli, "activity", "s1", "gate", "run", "--", process.execPath, "-e", kind], { env: nurMeldungen(hub.port) }));
      expect(result).toBe(0);
    } finally { await schliessen(hub.server); }
  });

  it("mit --keep-token sieht der Innenbefehl auch diesen Zugang", async () => {
    const hub = await meldungenSammeln();
    try {
      const kind = 'process.exit(process.env.ANCIENTVOID_ACTIVITY_TOKEN === "melder-token" ? 0 : 99)';
      const result = await ausgang(exec(process.execPath, [cli, "activity", "s1", "gate", "run", "--keep-token", "--", process.execPath, "-e", kind], { env: nurMeldungen(hub.port) }));
      expect(result).toBe(0);
    } finally { await schliessen(hub.server); }
  });
});
