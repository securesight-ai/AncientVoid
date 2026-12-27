import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SessionRecord } from "@ancientvoid/contracts";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { ProcessRunner } from "@ancientvoid/workers";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { createHubApp } from "../../../src/composition/app.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";
import { openTurnAdapter, waitFor } from "./activity-register.support.ts";

/**
 * EPIC-P123 T123.4 (ADR-0162): „Erledigt“ setzt und hebt nur ein Mensch; der Zustand übersteht den
 * Neustart des Hubs (K7), ein neuer Auftrag hebt ihn auf, Archivieren lässt ihn unberührt.
 */
const URL = (id: string) => `/api/sessions/${id}/done`;
const kindsOf = async (manager: SessionManager, id: string) => (await manager.tail(id, 0)).map((e) => (e.payload as { kind?: string }).kind);

describe("„Erledigt“ von Hand (ADR-0162)", () => {
  async function setup(dir: string, path: string, register: (registry: AdapterRegistry) => void = (r) => r.register("dummy", createDummy, { eventsPerSecond: 1, autoStopAfterEvents: 1 })) {
    const db = new HubDatabase(path);
    const registry = new AdapterRegistry();
    register(registry);
    const tokens = new TokenService(db);
    const manager = createSessionManager({ db, events: new EventStore(dir), adapters: registry, workers: new ProcessRunner() });
    const app = await createHubApp(hubAppDeps({ session: manager, db, tokens, registry, auth: { tokens, enforceTailnetIdentity: false } }));
    const call = async (method: "POST" | "GET", url: string, token: string, payload?: unknown) => {
      const res = await app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(payload !== undefined ? { payload: payload as object } : {}) });
      return { status: res.statusCode, body: res.json() as Record<string, unknown> };
    };
    const dispose = async () => { await manager.shutdown(); await app.close(); db.close(); };
    return { db, tokens, manager, app, call, dispose, human: tokens.issue("pixel").token, agent: tokens.issue("agent:mcp").token };
  }

  let dir: string;

  it("ein Mensch setzt und hebt auf; der Versuch eines Agenten steht im Journal", async () => {
    dir = await mkdtemp(join(tmpdir(), "av-done-"));
    const f = await setup(dir, ":memory:");
    try {
      const created = await f.manager.create({ adapter: "dummy", project: dir });
      await waitFor(async () => f.manager.get(created.id)?.status === "idle", "Zustand erreicht");
      const id = created.id;

      expect((await f.call("POST", URL(id), f.agent, { done: true })).status).toBe(403);
      expect(f.manager.get(id)?.doneAt).toBeNull();
      const denied = (await f.manager.tail(id, 0)).map((e) => e.payload as { kind: string; actor?: string });
      expect(denied).toContainEqual({ kind: "session.done_denied", actor: "agent:mcp", detail: expect.any(String) });
      expect((await f.call("POST", URL(id), f.agent, { done: false })).status).toBe(403);

      const set = await f.call("POST", URL(id), f.human, { done: true });
      expect(set.status).toBe(200);
      expect(typeof (set.body as SessionRecord).doneAt).toBe("string");
      expect((await kindsOf(f.manager, id)).slice(-1)).toEqual(["session.done_set"]);
      const again = await f.call("POST", URL(id), f.agent, { done: false });
      expect(again.status).toBe(403);
      expect(f.manager.get(id)?.doneAt).not.toBeNull();

      expect((await f.call("POST", URL(id), f.human, { done: false })).status).toBe(200);
      expect(f.manager.get(id)?.doneAt).toBeNull();
      expect((await kindsOf(f.manager, id)).slice(-1)).toEqual(["session.done_cleared"]);
      expect((await f.call("POST", URL(id), f.human, { done: "ja" })).status).toBe(400);
      expect((await f.call("POST", URL("fehlend"), f.human, { done: true })).status).toBe(404);
    } finally {
      await f.dispose();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("Neustart des Hubs: „erledigt“ steht identisch; ein neuer Auftrag hebt auf", async () => {
    dir = await mkdtemp(join(tmpdir(), "av-done-"));
    const path = join(dir, "hub.db");
    const first = await setup(dir, path);
    let id = "";
    let firstDoneAt!: string;
    try {
      id = (await first.manager.create({ adapter: "dummy", project: dir })).id;
      await waitFor(async () => first.manager.get(id)?.status === "idle", "Zustand erreicht");
      expect((await first.call("POST", URL(id), first.human, { done: true })).status).toBe(200);
      firstDoneAt = first.manager.require(id).doneAt ?? "";
      expect(firstDoneAt).not.toBe("");
    } finally {
      await first.dispose();
    }
    const second = await setup(dir, path);
    try {
      await second.manager.recoverAll();
      expect(second.manager.get(id)?.doneAt).toBe(firstDoneAt);
      expect((await second.call("GET", "/api/sessions", second.human)).status).toBe(200);

      const ack = await second.manager.steer(id, { kind: "prompt", text: "Noch einen Blick auf die Tests werfen" }, "pixel");
      expect(ack.ok).toBe(true);
      const kinds = await kindsOf(second.manager, id);
      expect(kinds.indexOf("session.done_cleared")).toBeGreaterThan(kinds.lastIndexOf("session.done_set"));
      expect(kinds.indexOf("session.done_cleared")).toBeLessThan(kinds.lastIndexOf("session.prompt"));
      expect(second.manager.get(id)?.doneAt).toBeNull();
      expect(second.manager.openActivities(id)).toEqual([]);
    } finally {
      await second.dispose();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("Archivieren lässt „erledigt“ unberührt und umgekehrt", async () => {
    dir = await mkdtemp(join(tmpdir(), "av-done-"));
    const f = await setup(dir, ":memory:");
    try {
      const id = (await f.manager.create({ adapter: "dummy", project: dir })).id;
      await waitFor(async () => f.manager.get(id)?.status === "idle", "Zustand erreicht");
      await f.call("POST", URL(id), f.human, { done: true });
      const doneAt = f.manager.get(id)?.doneAt;
      await f.call("POST", `/api/sessions/${id}/archive`, f.human, { archived: true });
      expect(f.manager.get(id)).toMatchObject({ archived: true, doneAt });
      await f.call("POST", `/api/sessions/${id}/archive`, f.human, { archived: false });
      await f.call("POST", URL(id), f.human, { done: false });
      expect(f.manager.get(id)).toMatchObject({ archived: false, doneAt: null });
      await f.call("POST", `/api/sessions/${id}/archive`, f.human, { archived: true });
      await f.call("POST", URL(id), f.human, { done: true });
      expect(f.manager.get(id)).toMatchObject({ archived: true, doneAt: expect.any(String) });
      expect((await kindsOf(f.manager, id)).filter((kind) => kind?.startsWith("session.done"))).toEqual(["session.done_set", "session.done_cleared", "session.done_set"]);
    } finally {
      await f.dispose();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("Neustart mit gemeldetem Hintergrundlauf: „erledigt“ und der Lauf stehen identisch, der Lauf genau einmal", async () => {
    dir = await mkdtemp(join(tmpdir(), "av-done-"));
    const path = join(dir, "hub.db");
    const open = (r: AdapterRegistry) => r.register("openturn", () => openTurnAdapter(false));
    const first = await setup(dir, path, open);
    let id = "";
    let firstDoneAt!: string;
    try {
      id = (await first.manager.create({ adapter: "openturn", project: dir, prompt: "arbeit" })).id;
      await waitFor(async () => (await kindsOf(first.manager, id)).includes("session.main_turn_start"), "Zustand erreicht");
      expect(await first.manager.registerActivity(id, "Diagnose-Unit")).toEqual({ id: expect.any(String) });
      expect((await first.call("POST", URL(id), first.human, { done: true })).status).toBe(200);
      firstDoneAt = first.manager.require(id).doneAt ?? "";
    } finally {
      // K7: Hard-Kill ohne sauberes Ende
      first.db.close();
      await first.app.close().catch(() => undefined);
    }
    const second = await setup(dir, path, open);
    try {
      await second.manager.recoverAll();
      expect(second.manager.get(id)?.doneAt).toBe(firstDoneAt);
      const tail = await second.manager.tail(id, 0);
      expect(tail.filter((e) => (e.payload as { kind?: string }).kind === "session.activity_begin")).toHaveLength(1);
      expect(tail.filter((e) => (e.payload as { kind?: string }).kind === "session.done_set")).toHaveLength(1);
      expect(second.manager.openActivities(id).map((a) => a.label)).toEqual(["Diagnose-Unit"]);
    } finally {
      await second.dispose();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
