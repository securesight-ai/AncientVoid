import { afterEach, beforeEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import type { FastifyInstance } from "fastify";
import { startTerminalApp, type TerminalHarness } from "./terminal.support.ts";

describe("terminal routes (ADR-0087)", () => {
  let app: FastifyInstance;
  let token: string;

  let harness: TerminalHarness;

  beforeEach(async () => {
    harness = await startTerminalApp();
    ({ app, token } = harness);
  });

  afterEach(async () => {
    await harness.stop();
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
});
