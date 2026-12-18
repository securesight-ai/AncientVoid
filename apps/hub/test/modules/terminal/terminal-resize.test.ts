import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import WebSocket from "ws";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import type { FastifyInstance } from "fastify";
import { createHubApp } from "../../../src/composition/app.ts";
import * as pty from "../../../src/features/terminal/application/pty-resize.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { startTerminalApp, until, type TerminalHarness } from "./terminal.support.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";

describe("terminal routes (ADR-0087) — Größe, Neuzeichnen, UTF-8", () => {
  let dir: string;
  let app: FastifyInstance;
  let sessions: SessionManager;
  let token: string;

  let harness: TerminalHarness;

  beforeEach(async () => {
    harness = await startTerminalApp();
    ({ dir, app, sessions, token } = harness);
  });

  afterEach(async () => {
    await harness.stop();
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
    const stty = vi.spyOn(pty, "resizePty").mockImplementation(async (io, slave, cols, rows, run) => {
      sizes.push([cols, rows]);
      return run ? real(io, slave, cols, rows, run) : real(io, slave, cols, rows);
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

  it("BUG-0336: ein r-Frame mit der geltenden Größe löst trotzdem zwei SIGWINCH aus (Reihe kurz weg, wieder her)", async () => {
    const sizes: [number, number][] = [];
    const real = pty.resizePty;
    const stty = vi.spyOn(pty, "resizePty").mockImplementation(async (io, slave, cols, rows, run) => {
      sizes.push([cols, rows]);
      return run ? real(io, slave, cols, rows, run) : real(io, slave, cols, rows);
    });
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.addresses()[0] as { address: string; port: number };
    const base = `http://${address.address}:${address.port}`;
    try {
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
      await until(() => Boolean(frames.find((f) => f.t === "s")), "Sitzungs-id");
      ws.send(JSON.stringify({ t: "i", d: "stty size\n" }));
      await until(() => frames.filter((f) => f.t === "o").map((f) => f.d).join("").includes("24 80"), "Anfangsgröße");
      expect(sizes).toEqual([]);
      ws.send(JSON.stringify({ t: "r", cols: 80, rows: 24 }));
      await until(() => sizes.length >= 3, "Größe plus zwei Stör-SIGWINCH", 15_000);
      expect(sizes).toEqual([[80, 24], [80, 23], [80, 24]]);
      ws.close(4000, "beenden");
      await once(ws, "close");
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
