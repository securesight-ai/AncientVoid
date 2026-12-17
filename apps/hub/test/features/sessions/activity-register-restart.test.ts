import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Adapter } from "@ancientvoid/contracts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { persistentTurnAdapter, openTurnAdapter, endsWithOpenActivity, waitFor, setup, kinds } from "./activity-register.support.ts";

/**
 * ADR-0074 / BUG-0155 (Issue #62): Eine Session ist so lange `working`, wie
 * zugehörige Arbeit läuft — auch wenn der Adapter das Zugende meldet. Externe
 * Jobs registrieren sich explizit; der Hub rät nie (PRD §8.5).
 */

describe("Aktivitätsregister — Neustart, Recovery, späte Enden (ADR-0074)", () => {

  it("BUG-0165: Hub-Restart mit offener Provider-Aktivität wird interrupted, nicht dauerhaft working", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-activity-"));
    const registry = new AdapterRegistry();
    registry.register("openturn-activity", () => openTurnAdapter(true));
    const dbPath = join(dir, "hub.db");
    const store = new EventStore(dir);
    {
      const db = new HubDatabase(dbPath);
      const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
      const record = await manager.create({ adapter: "openturn-activity", project: dir, prompt: "arbeit" });
      for (let i = 0; i < 250 && !(await kinds(manager, record.id)).includes("session.activity_begin"); i++) {
        await new Promise((r) => setTimeout(r, 20));
      }
      expect(manager.get(record.id)?.status).toBe("working");
      db.close(); // K7: Hard-Kill — der Worker und seine Provider-Aktivität sterben mit dem Hub
    }
    const db2 = new HubDatabase(dbPath);
    const manager2 = createSessionManager({ db: db2, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      await manager2.recoverAll();
      const [record] = manager2.list();
      // Der Zug ist abgeschnitten: interrupted statt dauerhaft working.
      expect(record?.status).toBe("interrupted");
      const all = await kinds(manager2, record!.id);
      expect(all).toContain("session.interrupted");
      expect(all).toContain("session.turn_end");
      // Die tote Provider-Aktivität ist ehrlich geschlossen — kein Eintrag bleibt offen.
      expect(all).toContain("session.activity_end");
      const beginId = (await manager2.tail(record!.id, 0)).map((e) => (e.payload as { kind?: string; id?: string })).find((e) => e.kind === "session.activity_begin")?.id;
      expect(await manager2.endActivity(record!.id, beginId!, 0)).toBe(false);
    } finally {
      await manager2.shutdown();
      db2.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("BUG-0165: abgeschnittener Zug mit externer Arbeit wird interrupted, die externe Arbeit bleibt offen", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-activity-"));
    const registry = new AdapterRegistry();
    registry.register("openturn", () => openTurnAdapter(false));
    const dbPath = join(dir, "hub.db");
    const store = new EventStore(dir);
    {
      const db = new HubDatabase(dbPath);
      const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
      const record = await manager.create({ adapter: "openturn", project: dir, prompt: "arbeit" });
      for (let i = 0; i < 250 && !(await kinds(manager, record.id)).includes("session.main_turn_start"); i++) {
        await new Promise((r) => setTimeout(r, 20));
      }
      const job = await manager.registerActivity(record.id, "Diagnose-Unit");
      expect(job).not.toBeNull();
      db.close(); // K7: Hard-Kill — Zug weg, die externe Unit läuft weiter
    }
    const db2 = new HubDatabase(dbPath);
    const manager2 = createSessionManager({ db: db2, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      await manager2.recoverAll();
      const [record] = manager2.list();
      expect(record?.status).toBe("interrupted");
      const all = await kinds(manager2, record!.id);
      expect(all).toContain("session.interrupted");
      // Die externe Arbeit läuft unabhängig weiter: Ihr Eintrag überlebt und
      // ihr spätes Ende wird angenommen (status bleibt interrupted — der
      // abgeschnittene Zug braucht eine Wiederaufnahme, kein stilles idle).
      const beginId = (await manager2.tail(record!.id, 0)).map((e) => (e.payload as { kind?: string; id?: string })).find((e) => e.kind === "session.activity_begin")?.id;
      expect(typeof beginId).toBe("string");
      expect(await manager2.endActivity(record!.id, beginId!, 0)).toBe(true);
      expect(manager2.get(record!.id)?.status).toBe("interrupted");
    } finally {
      await manager2.shutdown();
      db2.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("BUG-0209: ein beim Zugende offener Werkzeugaufruf hält die Session nicht auf working", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-activity-"));
    const registry = new AdapterRegistry();
    registry.register("open-activity", () => endsWithOpenActivity("tool:call_1", "tool"));
    const { manager, db } = setup(registry, dir);
    try {
      const record = await manager.create({ adapter: "open-activity", project: dir, prompt: "start" });
      // BUG-0406: Der Status `idle` steht vor dem `turn_end` im Journal. Auf das Ereignis warten,
      // nicht auf den Status — sonst liest dieser Fall unter I/O-Last ein Journal ohne turn_end.
      await waitFor(async () => (await kinds(manager, record.id)).includes("session.turn_end"), "turn_end trotz offenem Werkzeugaufruf");
      expect(manager.get(record.id)?.status).toBe("idle");
      const all = await kinds(manager, record.id);
      expect(all).toContain("session.activity_end");
      expect(all).toContain("session.turn_end");
      expect(all).not.toContain("session.activity_pending");
    } finally {
      await manager.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("BUG-0209: ein beim Zugende offener Subagent bleibt dagegen Arbeit (ADR-0074)", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-activity-"));
    const registry = new AdapterRegistry();
    registry.register("open-activity", () => endsWithOpenActivity("task:sub_1", "agent"));
    const { manager, db } = setup(registry, dir);
    try {
      const record = await manager.create({ adapter: "open-activity", project: dir, prompt: "start" });
      await waitFor(() => manager.get(record.id) !== undefined, "Session da");
      for (let i = 0; i < 100 && !(await kinds(manager, record.id)).includes("session.activity_pending"); i++) await new Promise((r) => setTimeout(r, 20));
      expect(manager.get(record.id)?.status).toBe("working");
      expect(await kinds(manager, record.id)).toContain("session.activity_pending");
    } finally {
      await manager.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("BUG-0209: Recovery schließt einen nach dem Hauptzug verwaisten Werkzeugaufruf und setzt idle", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-activity-"));
    const registry = new AdapterRegistry();
    const out: { ctx?: Parameters<Adapter["start"]>[1] } = {};
    registry.register("open-activity", () => endsWithOpenActivity("tool:call_0", "tool", out));
    const dbPath = join(dir, "hub.db");
    const store = new EventStore(dir);
    {
      const db = new HubDatabase(dbPath);
      const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
      const record = await manager.create({ adapter: "open-activity", project: dir, prompt: "start" });
      await waitFor(() => manager.get(record.id)?.status === "idle", "idle");
      // Spätes Update nach dem Zugende — niemand meldet je sein Ende (Journal von 976960bb).
      out.ctx!.activity?.({ id: "tool:late", kind: "tool", state: "running", label: "spät" });
      await waitFor(() => manager.get(record.id)?.status === "working", "working durch spätes Werkzeug");
      db.close(); // Hard-Kill
    }
    const db2 = new HubDatabase(dbPath);
    const manager2 = createSessionManager({ db: db2, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      await manager2.recoverAll();
      const [record] = manager2.list();
      expect(record?.status).toBe("idle");
      expect(await kinds(manager2, record!.id)).toContain("session.turn_end");
    } finally {
      await manager2.shutdown();
      db2.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
  it("verspätetes Ende einer unbekannten Aktivität (alte Generation) wird ignoriert", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-activity-"));
    const registry = new AdapterRegistry();
    registry.register("persistent", persistentTurnAdapter);
    const { manager, db } = setup(registry, dir);
    try {
      const record = await manager.create({ adapter: "persistent", project: dir, prompt: "start" });
      const job = await manager.registerActivity(record.id, "Alter Job");
      await manager.endActivity(record.id!, job!.id);
      await waitFor(() => manager.get(record.id)?.status === "idle", "idle");
      expect(await manager.endActivity(record.id!, job!.id, 0)).toBe(false); // doppelt/alte Generation
      expect(manager.get(record.id)?.status).toBe("idle");
      expect(await manager.registerActivity("gibts-nicht", "x")).toBeNull();
    } finally {
      await manager.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
  it("Registrierung einer Aktivität an einer idle Session macht sie working", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-activity-"));
    const registry = new AdapterRegistry();
    registry.register("persistent", persistentTurnAdapter);
    const { manager, db } = setup(registry, dir);
    try {
      const record = await manager.create({ adapter: "persistent", project: dir, prompt: "start" });
      await manager.steer(record.id, { kind: "prompt", text: "mach" }); // Zug endet, keine Aktivität
      await waitFor(() => manager.get(record.id)?.status === "idle", "idle nach Zug ohne Aktivität");
      const job = await manager.registerActivity(record.id, "Nacharbeit");
      expect(manager.get(record.id)?.status).toBe("working");
      await manager.endActivity(record.id!, job!.id);
      await waitFor(() => manager.get(record.id)?.status === "idle", "idle nach Ende");
    } finally {
      await manager.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
