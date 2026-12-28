import { describe, expect, it, beforeAll, afterAll, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { WebSocket, WebSocketServer } from "ws";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { SessionsService as SessionManager } from "../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../src/composition/db.ts";
import { EventStore } from "../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { createHubApp } from "../src/composition/app.ts";
import { createSessionManager } from "../../../apps/hub/test/support/session-manager.ts";
import { wireIdentity } from "../src/composition/identity.ts";
import { hubAppDeps } from "./support/hub-app-deps.ts";

describe("hub server — WS-Tail, hubctl tail, Diff", () => {
  let dir: string;
  let app: FastifyInstance;
  let token: string;
  let baseUrl: string;
  let tokens: ReturnType<typeof wireIdentity>["tokens"];
  let sessions: SessionManager;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-srv-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 10, autoStopAfterEvents: 25 });
    sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    tokens = wireIdentity(db).tokens;
    token = tokens.issue("test-device").token;
    app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      store,
    }));
    await app.listen({ port: 0, host: "127.0.0.1" });
    baseUrl = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  });

  afterAll(async () => {
    await app.close().catch(() => undefined);
    // BUG-0370: app.close() kehrt vor dem letzten Flush der Session-Ordner zurück.
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  async function createTailSession(): Promise<string> {
    const created = await app.inject({
      method: "POST", url: "/api/sessions", headers: { authorization: `Bearer ${token}` },
      payload: { adapter: "dummy", project: dir },
    });
    expect(created.statusCode).toBe(201);
    const { id } = created.json<{ id: string }>();
    await sessions.stop(id);
    return id;
  }

  it("WS tail closes a header-authenticated socket when the device token is revoked", async () => {
    const id = await createTailSession();
    const device = tokens.issue("header-tail-device");
    const ws = new WebSocket(`${baseUrl.replace("http", "ws")}/api/events/${id}/tail`, {
      headers: { authorization: `Bearer ${device.token}` },
    });
    try {
      await once(ws, "open");
      const pong = once(ws, "message");
      ws.send(JSON.stringify({ type: "ping" }));
      expect(JSON.parse(String((await pong)[0]))).toEqual({ type: "pong" });
      const closed = once(ws, "close", { signal: AbortSignal.timeout(3_500) });
      tokens.revoke(device.label);
      expect((await closed)[0]).toBe(4401);
    } finally {
      ws.terminate();
    }
  });

  it("WS tail tickets are scoped, single-use and subject to device revocation", async () => {
    const id = await createTailSession();
    const path = `/api/events/${id}/tail`;
    const device = tokens.issue("ticket-tail-device");
    const issue = () => app.inject({
      method: "POST", url: `${path}-ticket`, headers: { authorization: `Bearer ${device.token}` },
    });
    const queryIssuer = await app.inject({ method: "POST", url: `${path}-ticket?token=${device.token}` });
    expect(queryIssuer.statusCode).toBe(401);
    const issued = await issue();
    expect(issued.statusCode).toBe(201);
    expect(issued.headers["cache-control"]).toBe("no-store");
    const { ticket } = issued.json<{ ticket: string }>();
    const expiring = (await issue()).json<{ ticket: string; expiresAt: number }>();
    const revoked = (await issue()).json<{ ticket: string }>();
    const base = baseUrl.replace("http", "ws");
    async function denied(path: string): Promise<void> {
      const ws = new WebSocket(`${base}${path}`);
      try {
        expect((await once(ws, "close"))[0]).toBe(4401);
      } finally {
        ws.terminate();
      }
    }
    await denied(`${path}?token=${device.token}`);
    await denied(`${path}?ticket=invalid`);
    const clock = vi.spyOn(Date, "now").mockReturnValue(expiring.expiresAt);
    try {
      await denied(`${path}?ticket=${expiring.ticket}`);
    } finally {
      clock.mockRestore();
    }
    await denied(`/api/events/${crypto.randomUUID()}/tail?ticket=${ticket}`);
    const ws = new WebSocket(`${base}${path}?ticket=${ticket}`);
    try {
      await once(ws, "open");
      const pong = once(ws, "message");
      ws.send(JSON.stringify({ type: "ping" }));
      expect(JSON.parse(String((await pong)[0]))).toEqual({ type: "pong" });
      await denied(`${path}?ticket=${ticket}`);
      const closed = once(ws, "close", { signal: AbortSignal.timeout(3_500) });
      tokens.revoke(device.label);
      expect((await closed)[0]).toBe(4401);
      await denied(`${path}?ticket=${revoked.ticket}`);
    } finally {
      ws.terminate();
    }
  });

  it("hubctl tail -f prints events and exits when its device is revoked", async () => {
    const id = await createTailSession();
    const device = tokens.issue("hubctl-tail-device");
    const cli = fileURLToPath(new URL("../../hubctl/src/cli.ts", import.meta.url));
    const child = spawn(process.execPath, [cli, "tail", id, "-f"], {
      env: { ...process.env, ANCIENTVOID_URL: baseUrl, ANCIENTVOID_TOKEN: device.token },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let error = "";
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { error += chunk; });
    try {
      const exited = once(child, "close");
      const [chunk] = await Promise.race([
        // Der Kindprozess lädt hubctl frisch: allein 2,3 s für den ganzen Fall, unter der Last des Gates mehr als 5 s.
        once(child.stdout, "data", { signal: AbortSignal.timeout(15_000) }),
        exited.then(([code]) => { throw new Error(`hubctl exited early (${code}): ${error}`); }),
      ]);
      expect(String(chunk)).toMatch(/#\s*1\s/);
      tokens.revoke(device.label);
      expect((await exited)[0]).toBe(1);
      expect(error).toContain("4401");
    } finally {
      child.kill();
    }
  });

  it("hubctl tail -f survives a hub that is briefly unreachable", async () => {
    let posts = 0;
    const hellos: number[] = [];
    const wss = new WebSocketServer({ noServer: true });
    const stub = createServer((req, res) => {
      posts += 1;
      // Neustart: erst keine Verbindung, dann ein Proxy ohne Upstream.
      if (posts === 2) {
        req.socket.destroy();
        return;
      }
      res.writeHead(posts === 3 ? 502 : 201, { "content-type": "application/json" });
      res.end(JSON.stringify({ ticket: `ticket-${posts}`, expiresAt: Date.now() + 30_000 }));
    });
    stub.on("upgrade", (req, socket, head) => wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on("message", (raw: Buffer) => {
        hellos.push((JSON.parse(String(raw)) as { lastSeq: number }).lastSeq);
        const seq = hellos.length;
        const event = { seq, ts: "2026-11-25T00:00:00.000Z", type: "message", summary: `Ereignis ${seq}` };
        ws.send(JSON.stringify({ type: "events", sessionId: "s", events: [event], highWater: seq, dropped: false }));
        ws.close(hellos.length === 1 ? 1012 : 1000);
      });
    }));
    await new Promise<void>((resolve) => { stub.listen(0, "127.0.0.1", resolve); });
    const cli = fileURLToPath(new URL("../../hubctl/src/cli.ts", import.meta.url));
    const child = spawn(process.execPath, [cli, "tail", "s", "-f"], {
      env: { ...process.env, ANCIENTVOID_URL: `http://127.0.0.1:${(stub.address() as AddressInfo).port}`, ANCIENTVOID_TOKEN: "t" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let error = "";
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { error += chunk; });
    child.stdout.resume();
    try {
      const [code] = await once(child, "close", { signal: AbortSignal.timeout(12_000) });
      expect({ code, error }).toEqual({ code: 0, error: "" });
      expect(hellos).toEqual([0, 1]);
      expect(posts).toBe(4);
    } finally {
      child.kill();
      wss.close();
      stub.close();
    }
  }, 15_000);

  it("WS tail: hello → events flow with gapless seq deltas", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/sessions",
      headers: { authorization: `Bearer ${token}` },
      payload: { adapter: "dummy", project: dir },
    });
    const { id } = created.json() as { id: string };
    // BUG-0473: Ein Live-Ereignis, das ankommt, bevor der Server das Hallo verarbeitet hat, geht
    // vor die Nachhol-Seiten hinaus — dort gibt es noch keine Grundlinie. Hier steht die Session
    // beim Verbinden still; die Arbeit beginnt erst, wenn die Nachhol-Seite beim Stand angekommen
    // ist. Gemessen wird die Reihenfolge ab der Grundlinie, die das Hallo setzt.
    await sessions.stop(id);
    const stand = sessions.get(id)!.lastSeq;
    const wsUrl = baseUrl.replace("http", "ws");
    const ws = new WebSocket(`${wsUrl}/api/events/${id}/tail`, { headers: { authorization: `Bearer ${token}` } });
    type Nachricht = { type: string; events?: { seq: number }[]; highWater?: number };
    const received: Nachricht[] = [];
    const done = new Promise<void>((resolve, reject) => {
      // Eine echte Verbindung über den Socket — Wachhund statt deterministischer Uhr.
      const wachhund = setTimeout(() => reject(new Error("ws timeout")), 8000);
      ws.on("error", reject);
      ws.on("message", (raw: Buffer) => {
        const msg = JSON.parse(String(raw)) as Nachricht;
        received.push(msg);
        if (msg.type === "events" && msg.highWater === stand) void sessions.steer(id, { kind: "prompt", text: "nach dem Hallo" }).catch(reject);
        const live = received.filter((m) => m.type === "events" && (m.highWater ?? 0) > stand && (m.events?.length ?? 0) > 0);
        if (live.length >= 2) {
          clearTimeout(wachhund);
          ws.close();
          resolve();
        }
      });
      ws.on("open", () => ws.send(JSON.stringify({ type: "hello", lastSeq: 0 })));
    });
    await done;

    let prev = 0;
    for (const batch of received.filter((m) => m.type === "events")) {
      for (const e of batch.events ?? []) {
        expect(e.seq).toBe(prev + 1);
        prev = e.seq;
      }
    }
    expect(prev).toBeGreaterThan(stand);
  });

  it("WS resync: client-requested replay from store fills gaps", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/sessions",
      headers: { authorization: `Bearer ${token}` },
      payload: { adapter: "dummy", project: dir },
    });
    const { id } = created.json() as { id: string };
    await new Promise((r) => setTimeout(r, 400));
    const wsUrl = baseUrl.replace("http", "ws");
    const ws = new WebSocket(`${wsUrl}/api/events/${id}/tail`, { headers: { authorization: `Bearer ${token}` } });
    const resynced = new Promise<void>((resolve, reject) => {
      ws.on("error", reject);
      ws.on("message", (raw: Buffer) => {
        const msg = JSON.parse(String(raw)) as { type: string; events?: { seq: number }[] };
        if (msg.type === "events" && (msg.events?.length ?? 0) > 3) {
          const seqs = (msg.events ?? []).map((e) => e.seq);
          expect(seqs[0]).toBe(1); // resync from 0 replays from the first event
          ws.close();
          resolve();
        }
      });
      ws.on("open", () => ws.send(JSON.stringify({ type: "resync", since: 0 })));
      setTimeout(() => reject(new Error("ws resync timeout")), 8000);
    });
    await resynced;
  });

  it("404s GET /api/sessions/:id/diff for an unknown session", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/sessions/nope/diff",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(404);
  });

  it("GET /api/sessions/:id/diff returns a real diff for a session in a real git repo (T1.6-4/5)", async () => {
    const { mkdtemp: mkdtempFs, writeFile } = await import("node:fs/promises");
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const execFileAsync = promisify(execFile);
    const repo = await mkdtempFs(join(tmpdir(), "ancientvoid-diff-repo-"));
    await execFileAsync("git", ["init", "-q", repo]);
    await execFileAsync("git", ["-C", repo, "config", "user.email", "test@example.com"]);
    await execFileAsync("git", ["-C", repo, "config", "user.name", "Test"]);
    await writeFile(join(repo, "a.txt"), "one\n");
    await execFileAsync("git", ["-C", repo, "add", "a.txt"]);
    await execFileAsync("git", ["-C", repo, "commit", "-q", "-m", "init"]);
    await writeFile(join(repo, "a.txt"), "one\ntwo\n");

    const created = await app.inject({
      method: "POST",
      url: "/api/sessions",
      headers: { authorization: `Bearer ${token}` },
      payload: { adapter: "dummy", project: repo },
    });
    const { id } = created.json() as { id: string };
    const res = await app.inject({
      method: "GET",
      url: `/api/sessions/${id}/diff`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { files: { path: string; additions: number }[]; patch: string };
    expect(body.files).toMatchObject([{ path: "a.txt", additions: 1, deletions: 0, binary: false }]);
    expect(body.patch).toContain("+two");
    await rm(repo, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
});
