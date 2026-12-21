// Tier B (Port-Bindung). EPIC-P104 T104.7: die Spieler-Endpunkte am echten Hub,
// die Brücke mit Attrappen-Transport — determinatisch auf jedem Rechner, ohne cliamp.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { PlayerBridge, type CliampTransport, defaultPlayerIo } from "../../../src/features/player/index.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";

class FakeTransport implements CliampTransport {
  readonly sent: string[][] = [];
  capabilities = [{ name: "play", description: "", async: true, parameters: [] }, { name: "device", description: "", async: true, parameters: ["name"] }];
  async json(args: string[]): Promise<unknown> {
    this.sent.push(args);
    if (args[1] === "capabilities") return { version: 2, ok: true, result: this.capabilities };
    if (args[1] === "state") return { version: 2, ok: true, snapshot: { state: "stopped", queue: [{ title: "attrappe" }] } };
    if (args[1] === "call") return { version: 2, ok: true, job: { state: "succeeded", operation: args[2], result: { ok: true } } };
    throw new Error(`unbekannter Attrappen-Zweig: ${args.join(" ")}`);
  }
  async ok(args: string[]): Promise<void> {
    this.okSent.push(args);
  }
  async text(args: string[]): Promise<string> {
    this.sent.push(args);
    if (args[0] === "device" && args[1] === "list") return "* attrappe\n";
    throw new Error(`unbekannter Attrappen-Zweig: ${args.join(" ")}`);
  }
  startDaemon(): void {
    throw new Error("startDaemon ist aus (startDaemon: false) — die Brücke darf den Daemon nicht starten.");
  }
  readonly okSent: string[][] = [];
  private lineCb: ((line: string) => void) | null = null;
  async stream(_args: string[], onLine: (line: string) => void): Promise<void> {
    this.lineCb = onLine;
    await new Promise<void>(() => undefined);
  }
  emit(line: string): void {
    this.lineCb?.(line);
  }
}

describe("player routes (T104.7)", () => {
  let dir: string;
  let app: FastifyInstance;
  let token: string;
  let transport: FakeTransport;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-p104-hub-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const tokens = new TokenService(db);
    token = tokens.issue("test-device").token;
    const registry = new AdapterRegistry();
    transport = new FakeTransport();
    const bridge = new PlayerBridge({ io: defaultPlayerIo(), transport, dataDir: dir, startDaemon: false });
    await bridge.start();
    const sessions = createSessionManager({ db, events: store, adapters: registry, workers: new ProcessRunner() });
    app = await createHubApp(hubAppDeps({
      session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      store,
      player: { bridge },
    }));
    await app.listen({ port: 0, host: "127.0.0.1" });
  });

  afterAll(async () => {
    await app.close().catch(() => undefined);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  const api = (path: string, init?: RequestInit) =>
    fetch(`http://127.0.0.1:${(app.server.address() as { port: number }).port}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...init?.headers },
    });

  it("weist freie Stream-Adressen und leere Suchbegriffe ab", async () => {
    for (const body of [{ station: "https://example.com" }, { query: " " }, { station: "dronezone", query: "x" }]) {
      expect((await api("/api/player/source", { method: "POST", body: JSON.stringify(body) })).status).toBe(400);
    }
  });

  it("liefert die Registry und den Status — ohne cliamp sichtbar, nie blind", async () => {
    const tabs = await (await api("/api/player/tabs")).json();
    expect((tabs as { id: string }[]).map((t) => t.id)).toEqual(["player", "youtube", "streaming", "games"]);
    const status = (await (await api("/api/player")).json()) as { status: { status: string; capabilities: string[] } };
    expect(status.status.status).toBe("running");
    expect(status.status.capabilities).toContain("play");
  });

  it("gateet Befehle: nicht gemeldete Operationen werden abgewiesen, gemeldete durchgereicht", async () => {
    const gated = await api("/api/player/call", { method: "POST", body: JSON.stringify({ op: "queue.list", params: {} }) });
    expect(gated.status).toBe(422);
    const okCall = await api("/api/player/call", { method: "POST", body: JSON.stringify({ op: "play", params: {} }) });
    expect(okCall.status).toBe(200);
    expect(transport.sent.some((a) => a[2] === "play")).toBe(true);
  });

  it("Paste: validierte YouTube-URL erreicht den Transport, die Historie behält sie (K7)", async () => {
    const res = await api("/api/player/paste", { method: "POST", body: JSON.stringify({ url: "https://www.youtube.com/watch?v=p104test" }) });
    expect(res.status).toBe(200);
    expect(transport.okSent.at(-1)?.[0]).toBe("open");
    const bad = await api("/api/player/paste", { method: "POST", body: JSON.stringify({ url: "javascript:alert(1)" }) });
    expect(bad.status).toBe(400);
    const hist = (await (await api("/api/player/pastes")).json()) as { ok: boolean }[];
    expect(hist.at(-1)).toMatchObject({ ok: true });
  });

  it("AC-P104-6: ein Event aus der Ndjson-Pumpe erreicht den SSE-Leser in unter zwei Sekunden", async () => {
    const res = await api("/api/player/events");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    const t0 = performance.now();
    let seen = "";
    const deadline = performance.now() + 2000;
    while (!seen.includes("runtime.state") && performance.now() < deadline) {
      transport.emit(JSON.stringify({ event: "runtime.state", seq: 99, data: { state: "playing" } }));
      const chunk = await Promise.race([reader.read(), new Promise<null>((r) => setTimeout(() => r(null), 300))]);
      if (chunk && !chunk.done && chunk.value) seen += decoder.decode(chunk.value);
    }
    expect(seen).toContain("runtime.state");
    expect(performance.now() - t0).toBeLessThan(2000);
    await reader.cancel();
  });
});
