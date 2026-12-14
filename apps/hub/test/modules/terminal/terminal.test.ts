import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import type { FastifyInstance } from "fastify";
import { createHubApp } from "../../../src/composition/app.ts";
import { hubAppDeps } from "../../../../../apps/hub/test/support/hub-app-deps.ts";
import { splitBacklog, tailWellFormed } from "../../../src/features/terminal/presentation/terminal.routes.ts";
import * as pty from "../../../src/features/terminal/application/pty-resize.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";

/** Wartet, bis die Bedingung steht — ohne feste Pausen. */
async function until(check: () => boolean, label = "Bedingung", ms = 10_000): Promise<void> {
  const stop = Date.now() + ms;
  while (!check()) {
    if (Date.now() > stop) throw new Error(`timeout: ${label}`);
    await new Promise((r) => setTimeout(r, 25));
  }
}
describe("terminal routes (ADR-0087)", () => {
  let dir: string;
  let app: FastifyInstance;
  let sessions: SessionManager;
  let token: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-term-"));
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    const tokens = new TokenService(db);
    sessions = createSessionManager({
                                    db: db,
                                    events: new EventStore(join(dir, "data")),
                                    adapters: registry,
                                    workers: new ProcessRunner(),
                                  });
    app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      terminals: [
        { id: "hub", label: "Hub-Host", local: true },
        { id: "evo", label: "evox2", ssh: "evo" },
      ],
    }));
    token = tokens.issue("pixel").token;
  });

  afterEach(async () => {
    await sessions.shutdown();
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  it("GET /api/terminals listet nur die Allowlist", async () => {
    const res = await app.inject({ method: "GET", url: "/api/terminals", headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      terminals: [
        { id: "hub", label: "Hub-Host", local: true },
        { id: "evo", label: "evox2", ssh: "evo" },
      ],
    });
  });

  it("Ticket braucht Auth und bekannte id", async () => {
    const noAuth = await app.inject({ method: "POST", url: "/api/terminals/hub/ticket", payload: {} });
    expect(noAuth.statusCode).toBe(401);
    const missing = await app.inject({
      method: "POST",
      url: "/api/terminals/nope/ticket",
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });
    expect(missing.statusCode).toBe(404);
    const ok = await app.inject({
      method: "POST",
      url: "/api/terminals/hub/ticket",
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });
    expect(ok.statusCode).toBe(201);
    const body = ok.json() as { ticket: string; expiresAt: number };
    expect(body.ticket.length).toBeGreaterThan(20);
    expect(body.expiresAt).toBeGreaterThan(Date.now());
  });

  it("Stream: Ticket-WS kommt durch die Auth (Browser sends no Bearer)", async () => {
    // BUG: Browser-WebSockets können keinen Authorization-Header tragen. Der
    // Upgrade auf /api/terminals/:id/stream muss wie bei STT am authHook
    // vorbeikommen; das kurzlebige Ticket authentifiziert die Route selbst.
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.addresses()[0] as { address: string; port: number };
    const base = `http://${address.address}:${address.port}`;
    const res = await fetch(`${base}/api/terminals/hub/ticket`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: "{}",
    });
    expect(res.status).toBe(201);
    const { ticket } = (await res.json()) as { ticket: string };
    const ws = new WebSocket(`${base.replace("http", "ws")}/api/terminals/hub/stream?ticket=${encodeURIComponent(ticket)}&cols=80&rows=24`);
    const outcome = await new Promise<{ code: number; reason: string; opened: boolean; firstFrame: string | null }>((resolve) => {
      let opened = false;
      const timer = setTimeout(() => resolve({ code: -1, reason: "timeout", opened, firstFrame: null }), 10_000);
      ws.on("open", () => {
        opened = true;
      });
      ws.on("message", (raw) => {
        clearTimeout(timer);
        ws.close(1000, "test done");
        resolve({ code: 1000, reason: "", opened, firstFrame: String(raw) });
      });
      ws.on("unexpected-response", (_req, resp) => {
        clearTimeout(timer);
        resolve({ code: resp.statusCode ?? 0, reason: "http rejected", opened: false, firstFrame: null });
      });
      ws.on("close", (code, reason) => {
        clearTimeout(timer);
        if (!opened) resolve({ code, reason: String(reason), opened, firstFrame: null });
      });
    });
    expect(outcome.opened, `WS upgrade durch die Auth: ${JSON.stringify(outcome)}`).toBe(true);
    // Erstes Frame ist die Sitzungs-id (Nachtrag ADR-0087), dann die Ausgabe.
    expect(outcome.firstFrame).toContain("\"t\":\"s\"");
    await new Promise((done) => ws.on("close", () => done(null)));
  });

  it("Sitzung überlebt das Trennen und hängt per ?session= wieder an", async () => {
    // Nutzerwunsch 20.11.2026: aus dem Terminal springen darf die Shell nicht
    // beenden; beim Zurückkommen kommt dieselbe Shell samt Ausgabe wieder.
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.addresses()[0] as { address: string; port: number };
    const base = `http://${address.address}:${address.port}`;
    const open = async (session?: string) => {
      const res = await fetch(`${base}/api/terminals/hub/ticket`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: "{}",
      });
      const { ticket } = (await res.json()) as { ticket: string };
      const extra = session ? `&session=${encodeURIComponent(session)}` : "";
      const ws = new WebSocket(`${base.replace("http", "ws")}/api/terminals/hub/stream?ticket=${encodeURIComponent(ticket)}&cols=80&rows=24${extra}`);
      const frames: { t: string; d?: string; id?: string }[] = [];
      ws.on("message", (raw) => frames.push(JSON.parse(String(raw)) as { t: string; d?: string; id?: string }));
      await new Promise((done, fail) => {
        ws.once("open", done);
        ws.once("error", fail);
      });
      return { ws, frames };
    };
    const until = async (check: () => boolean, label: string) => {
      const stop = Date.now() + 10_000;
      while (!check()) {
        if (Date.now() > stop) throw new Error(`timeout: ${label}`);
        await new Promise((r) => setTimeout(r, 25));
      }
    };
    const output = (frames: { t: string; d?: string }[]) => frames.filter((f) => f.t === "o").map((f) => f.d).join("");
    const sessionId = (frames: { t: string; id?: string }[]) => frames.find((f) => f.t === "s")?.id;

    const first = await open();
    await until(() => Boolean(sessionId(first.frames)), "Sitzungs-id");
    const id = sessionId(first.frames)!;
    first.ws.send(JSON.stringify({ t: "i", d: "export HALTE=$((40+2)); echo marke-$HALTE\n" }));
    await until(() => output(first.frames).includes("marke-42"), "erste Ausgabe");
    first.ws.close(1000, "Tab verlassen");
    await new Promise((done) => first.ws.once("close", done));

    const back = await open(id);
    await until(() => output(back.frames).includes("marke-42"), "Backlog nach Wiederverbinden");
    expect(sessionId(back.frames)).toBe(id);
    back.ws.send(JSON.stringify({ t: "i", d: "echo noch-$HALTE\n" }));
    await until(() => output(back.frames).includes("noch-42"), "dieselbe Shell");
    back.ws.close(4000, "beenden");
    await new Promise((done) => back.ws.once("close", done));

    const fresh = await open(id);
    await until(() => Boolean(sessionId(fresh.frames)), "neue Sitzung");
    expect(sessionId(fresh.frames)).not.toBe(id);
    fresh.ws.close(4000, "beenden");
    await new Promise((done) => fresh.ws.once("close", done));
  });

  it("Stream: abgelaufenes/falsches Ticket wird abgewiesen", async () => {
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.addresses()[0] as { address: string; port: number };
    const base = `ws://${address.address}:${address.port}`;
    const ws = new WebSocket(`${base}/api/terminals/hub/stream?ticket=falsch&cols=80&rows=24`);
    const code = await new Promise<number>((resolve) => {
      ws.on("close", (c) => resolve(c));
      ws.on("unexpected-response", (_req, resp) => resolve(resp.statusCode ?? 0));
    });
    expect(code).toBe(4401);
  });

  /** ADR-0087 Nachtrag 2026-11-28: `script` allokiert das PTY ohne Größe —
   * TUIs (herdr) verweigern dann den Start („zero-sized grid“). Der Spawn
   * dimensioniert per stty-Präfix, bevor die Shell startet. */
  it("PTY-Größe: Start-cols/rows stehen in der Sitzung (stty-Präfix)", async () => {
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.addresses()[0] as { address: string; port: number };
    const base = `http://${address.address}:${address.port}`;
    const res = await fetch(`${base}/api/terminals/hub/ticket`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: "{}",
    });
    const { ticket } = (await res.json()) as { ticket: string };
    const ws = new WebSocket(`${base.replace("http", "ws")}/api/terminals/hub/stream?ticket=${encodeURIComponent(ticket)}&cols=101&rows=31`);
    const frames: { t: string; d?: string }[] = [];
    ws.on("message", (raw) => frames.push(JSON.parse(String(raw)) as { t: string; d?: string }));
    await new Promise((done, fail) => {
      ws.once("open", done);
      ws.once("error", fail);
    });
    const output = () => frames.filter((f) => f.t === "o").map((f) => f.d).join("");
    const until = async (check: () => boolean, label: string) => {
      const stop = Date.now() + 10_000;
      while (!check()) {
        if (Date.now() > stop) throw new Error(`timeout: ${label}`);
        await new Promise((r) => setTimeout(r, 25));
      }
    };
    await until(() => Boolean(frames.find((f) => f.t === "s")), "Sitzungs-id");
    ws.send(JSON.stringify({ t: "i", d: "stty size\n" }));
    await until(() => output().includes("31 101"), "PTY-Größe 31x101");
    ws.close(4000, "beenden");
    await new Promise((done) => ws.once("close", done));
  });

  it("BUG-0310: r-Frames vor dem PTY-Start setzen nach der Initialisierung die jüngste Größe", async () => {
    const ready = join(dir, "pty-ready");
    const realStty = execFileSync("sh", ["-c", "command -v stty"], { encoding: "utf8" }).trim();
    // Halte genau das initiale stty an; der Test gibt es erst nach beiden r-Frames frei.
    await writeFile(join(dir, "stty"), [
      "#!/bin/sh",
      'if [ "$1" = rows ]; then while [ ! -f "$AV_TEST_PTY_READY" ]; do sleep 0.02; done; fi',
      'exec "$AV_TEST_REAL_STTY" "$@"',
      "",
    ].join("\n"), { mode: 0o755 });
    vi.stubEnv("PATH", `${dir}:${process.env.PATH}`);
    vi.stubEnv("AV_TEST_PTY_READY", ready);
    vi.stubEnv("AV_TEST_REAL_STTY", realStty);
    const lookup = vi.spyOn(pty, "ptySlavePath");
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.addresses()[0] as { address: string; port: number };
    const base = `http://${address.address}:${address.port}`;
    const res = await fetch(`${base}/api/terminals/hub/ticket`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: "{}",
    });
    const { ticket } = (await res.json()) as { ticket: string };
    const ws = new WebSocket(`${base.replace("http", "ws")}/api/terminals/hub/stream?ticket=${encodeURIComponent(ticket)}&cols=80&rows=24`);
    const frames: { t: string; d?: string }[] = [];
    ws.on("message", (raw) => frames.push(JSON.parse(String(raw)) as { t: string; d?: string }));
    await new Promise((done, fail) => {
      ws.once("open", done);
      ws.once("error", fail);
    });
    const output = () => frames.filter((f) => f.t === "o").map((f) => f.d).join("");
    const until = async (check: () => boolean, label: string) => {
      const stop = Date.now() + 10_000;
      while (!check()) {
        if (Date.now() > stop) throw new Error(`timeout: ${label}`);
        await new Promise((r) => setTimeout(r, 25));
      }
    };
    try {
      await until(() => Boolean(frames.find((f) => f.t === "s")), "Sitzungs-id");
      ws.send(JSON.stringify({ t: "r", cols: 110, rows: 18 }));
      ws.send(JSON.stringify({ t: "r", cols: 120, rows: 20 }));
      const seen = once(ws, "pong");
      ws.ping();
      await seen;
      expect(lookup).not.toHaveBeenCalled();

      await writeFile(ready, "");
      await until(() => {
        ws.send(JSON.stringify({ t: "i", d: "stty size\n" }));
        return output().includes("20 120");
      }, "Resize auf 20x120");
    } finally {
      lookup.mockRestore();
      vi.unstubAllEnvs();
      await writeFile(ready, "");
      ws.close(4000, "beenden");
      await once(ws, "close");
    }
  });

  it("BUG-0332: Wiederanhängen stößt die TUI zum Neuzeichnen an (Reihe kurz weg, wieder her)", async () => {
    // Der Backlog ist nur ein Schwanz (64 000 Zeichen) — eine diff-basierte TUI
    // wie herdr ergibt darauf ein zerstückeltes Bild. Jedes SIGWINCH lässt sie
    // komplett neu zeichnen; eine unveränderte Größe schickt keins.
    const sizes: [number, number][] = [];
    const real = pty.resizePty;
    const stty = vi.spyOn(pty, "resizePty").mockImplementation(async (slave, cols, rows, run) => {
      sizes.push([cols, rows]);
      return run ? real(slave, cols, rows, run) : real(slave, cols, rows);
    });
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.addresses()[0] as { address: string; port: number };
    const base = `http://${address.address}:${address.port}`;
    const open = async (session?: string) => {
      const res = await fetch(`${base}/api/terminals/hub/ticket`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: "{}",
      });
      const { ticket } = (await res.json()) as { ticket: string };
      const extra = session ? `&session=${encodeURIComponent(session)}` : "";
      const ws = new WebSocket(`${base.replace("http", "ws")}/api/terminals/hub/stream?ticket=${encodeURIComponent(ticket)}&cols=80&rows=24${extra}`);
      const frames: { t: string; d?: string; id?: string }[] = [];
      ws.on("message", (raw) => frames.push(JSON.parse(String(raw)) as { t: string; d?: string; id?: string }));
      await new Promise((done, fail) => {
        ws.once("open", done);
        ws.once("error", fail);
      });
      return { ws, frames };
    };
    const output = (frames: { t: string; d?: string }[]) => frames.filter((f) => f.t === "o").map((f) => f.d).join("");
    const close = async (ws: WebSocket) => {
      ws.close(1000, "Tab verlassen");
      await once(ws, "close");
    };
    try {
      const first = await open();
      await until(() => Boolean(first.frames.find((f) => f.t === "s")), "Sitzungs-id");
      const id = first.frames.find((f) => f.t === "s")!.id!;
      first.ws.send(JSON.stringify({ t: "i", d: "stty size\n" }));
      await until(() => output(first.frames).includes("24 80"), "Größe vor dem Trennen");
      await close(first.ws);
      expect(sizes, "erste Verbindung dimensioniert per stty-Präfix, ohne resizePty").toEqual([]);

      const back = await open(id);
      await until(() => sizes.length >= 3, "Größe des neuen Clients plus zwei Stör-SIGWINCH", 15_000);
      // Erst die Größe des Clients, dann Reihe kurz weg und wieder her — am Ende die echte Größe.
      expect(sizes).toEqual([[80, 24], [80, 23], [80, 24]]);
      back.ws.send(JSON.stringify({ t: "i", d: "stty size\n" }));
      await until(() => output(back.frames).includes("24 80"), "Größe nach dem Wiederanhängen");
      back.ws.send(JSON.stringify({ t: "r", cols: 90, rows: 20 }));
      await until(() => sizes.at(-1)?.[0] === 90, "Live-Resize");
      expect(sizes.at(-1)).toEqual([90, 20]);
      back.ws.close(4000, "beenden");
      await once(back.ws, "close");
    } finally {
      stty.mockRestore();
    }
  }, 30_000);

  it("ohne terminals[]: leere Liste", async () => {
    await sessions.shutdown();
    await app.close();
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    const tokens = new TokenService(db);
    sessions = createSessionManager({
                                    db: db,
                                    events: new EventStore(join(dir, "data2")),
                                    adapters: registry,
                                    workers: new ProcessRunner(),
                                  });
    app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
    }));
    const t = tokens.issue("pixel2").token;
    const res = await app.inject({ method: "GET", url: "/api/terminals", headers: { authorization: `Bearer ${t}` } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ terminals: [] });
  });

  it("BUG-0331: UTF-8 über Chunk-Grenzen bleibt heil", async () => {
    await sessions.shutdown();
    await app.close();
    // „ä“ = C3 A4, absichtlich in zwei PTY-Schreibungen: die Pause erzwingt
    // zwei data-Chunks mit der Byte-Grenze mitten im Zeichen.
    const split = join(dir, "split.sh");
    await writeFile(split, "#!/bin/sh\nprintf '\\303'\nsleep 0.2\nprintf '\\244\\n'\n", { mode: 0o755 });
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    const tokens = new TokenService(db);
    sessions = createSessionManager({
                                    db: db,
                                    events: new EventStore(join(dir, "data3")),
                                    adapters: registry,
                                    workers: new ProcessRunner(),
                                  });
    app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      terminals: [{ id: "split", label: "Split", local: true, shell: split }],
    }));
    const t = tokens.issue("pixel3").token;
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.addresses()[0] as { address: string; port: number };
    const base = `http://${address.address}:${address.port}`;
    const res = await fetch(`${base}/api/terminals/split/ticket`, {
      method: "POST",
      headers: { authorization: `Bearer ${t}`, "content-type": "application/json" },
      body: "{}",
    });
    const { ticket } = (await res.json()) as { ticket: string };
    const ws = new WebSocket(`${base.replace("http", "ws")}/api/terminals/split/stream?ticket=${encodeURIComponent(ticket)}&cols=80&rows=24`);
    const frames: { t: string; d?: string }[] = [];
    ws.on("message", (raw) => frames.push(JSON.parse(String(raw)) as { t: string; d?: string }));
    await new Promise((done, fail) => {
      ws.once("open", done);
      ws.once("error", fail);
    });
    // Das Skript endet von selbst: der x-Frame ist das fertige Signal; der
    // Hub schließt danach selbst (1000 „exit“) — nur warten, wenn noch offen.
    await until(() => frames.some((f) => f.t === "x"));
    if (ws.readyState !== WebSocket.CLOSED) {
      ws.close(4000, "beenden");
      await once(ws, "close");
    }
    const output = frames.filter((f) => f.t === "o").map((f) => f.d).join("");
    // Das PTY übersetzt `\n` zu `\r\n` — das Zeichen selbst muss heil sein.
    expect(output).toContain("\u00e4\r\n");
    expect(output).not.toContain("\uFFFD");
  });
});

describe("splitBacklog", () => {
  it("teilt ohne Surrogatpaare zu zerreissen (4-Byte-Zeichen am Rand)", () => {
    const text = `${"a".repeat(15)}\u{1F600}b`;
    expect(splitBacklog(text, 16)).toEqual([`${"a".repeat(15)}\u{1F600}`, "b"]);
  });

  it("ASCII wird an der vorgegebenen Stelle geteilt", () => {
    expect(splitBacklog("abc", 2)).toEqual(["ab", "c"]);
    expect(splitBacklog("", 16)).toEqual([]);
  });
});
describe("tailWellFormed", () => {
  it("fällt eine abgeschnittene zweite Paarhälfte am Anfang weg", () => {
    // Schnitt mitten im Paar: die zweite Hälfte allein wäre ein � — weg.
    expect(tailWellFormed(`x\u{1F600}yz`, 3)).toBe("yz");
    // Schnitt genau vor dem Paar: es bleibt heil.
    expect(tailWellFormed(`x\u{1F600}yz`, 4)).toBe(`\u{1F600}yz`);
    expect(tailWellFormed("abcdef", 3)).toBe("def");
    expect(tailWellFormed("ab", 5)).toBe("ab");
  });
});
