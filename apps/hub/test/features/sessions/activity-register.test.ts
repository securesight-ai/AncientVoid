import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ActivityReport, basicFeatures, type Adapter } from "@ancientvoid/contracts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { persistentTurnAdapter, heartbeatAdapter, waitFor, setup, kinds, begins } from "./activity-register.support.ts";

/**
 * ADR-0074 / BUG-0155 (Issue #62): Eine Session ist so lange `working`, wie
 * zugehörige Arbeit läuft — auch wenn der Adapter das Zugende meldet. Externe
 * Jobs registrieren sich explizit; der Hub rät nie (PRD §8.5).
 */









describe("Aktivitätsregister (ADR-0074, BUG-0155)", () => {
  it("Wiederholte Provider-Running-Reports emittieren activity_begin genau einmal (BUG-0220)", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-activity-"));
    const registry = new AdapterRegistry();
    const out: { ctx?: Parameters<Adapter["start"]>[1] } = {};
    registry.register("heartbeat", () => heartbeatAdapter("tool:dup", 3, out));
    const { manager, db } = setup(registry, dir);
    try {
      const record = await manager.create({ adapter: "heartbeat", project: dir, prompt: "start" });
      for (let i = 0; i < 250 && (await begins(manager, record.id, "tool:dup")) < 1; i++) {
        await new Promise((r) => setTimeout(r, 20));
      }
      expect(await begins(manager, record.id, "tool:dup")).toBe(1);
      // Wiederbeginn nach Ende bleibt erlaubt: dieselbe ID darf erneut beginnen.
      out.ctx?.activity?.({ id: "tool:dup", kind: "tool", state: "completed" });
      out.ctx?.activity?.({ id: "tool:dup", kind: "tool", state: "running", label: "neuer Lauf" });
      for (let i = 0; i < 250 && (await begins(manager, record.id, "tool:dup")) < 2; i++) {
        await new Promise((r) => setTimeout(r, 20));
      }
      expect(await begins(manager, record.id, "tool:dup")).toBe(2);
    } finally {
      await manager.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("Externer Herzschlag (hubctl activity) emittiert activity_begin nur beim ersten Running-Report (BUG-0220)", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-activity-"));
    const registry = new AdapterRegistry();
    registry.register("persistent", persistentTurnAdapter);
    const { manager, db } = setup(registry, dir);
    try {
      const record = await manager.create({ adapter: "persistent", project: dir, prompt: "start" });
      const report = (state: "running" | "completed") =>
        ActivityReport.parse({ id: "heartbeat", kind: "job", state, label: " langer Lauf " });
      expect((await manager.activity(record.id, report("running"))).ok).toBe(true);
      for (let i = 0; i < 250 && (await begins(manager, record.id, "job:heartbeat")) < 1; i++) {
        await new Promise((r) => setTimeout(r, 20));
      }
      for (let i = 0; i < 3; i++) {
        expect((await manager.activity(record.id, report("running"))).ok).toBe(true); // Herzschlag
      }
      expect(await begins(manager, record.id, "job:heartbeat")).toBe(1);
      expect((await manager.activity(record.id, report("completed"))).ok).toBe(true);
      expect((await manager.activity(record.id, report("running"))).ok).toBe(true); // Wiederbeginn nach Ende
      for (let i = 0; i < 250 && (await begins(manager, record.id, "job:heartbeat")) < 2; i++) {
        await new Promise((r) => setTimeout(r, 20));
      }
      expect(await begins(manager, record.id, "job:heartbeat")).toBe(2);
    } finally {
      await manager.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("Zugende bei laufender Aktivität bleibt working und nennt die offene Arbeit", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-activity-"));
    const registry = new AdapterRegistry();
    registry.register("persistent", persistentTurnAdapter);
    const { manager, db } = setup(registry, dir);
    try {
      const record = await manager.create({ adapter: "persistent", project: dir, prompt: "start" });
      const job = await manager.registerActivity(record.id, "TTFS-Messlauf (systemd-Unit)");
      expect(job).not.toBeNull();
      // Zug meldet Ende — die Session bleibt working, turn_end bleibt aus.
      await manager.steer(record.id, { kind: "prompt", text: "mach" });
      const pendingSeen = async () => (await kinds(manager, record.id)).includes("session.activity_pending");
      for (let i = 0; i < 100 && !(await pendingSeen()); i++) await new Promise((r) => setTimeout(r, 20));
      expect(manager.get(record.id)?.status).toBe("working");
      expect(await kinds(manager, record.id)).toContain("session.activity_begin");
      expect(await kinds(manager, record.id)).not.toContain("session.turn_end");
      expect(await kinds(manager, record.id)).toContain("session.activity_pending");
      // Letzte Aktivität endet → idle + turn_end.
      expect(await manager.endActivity(record.id!, job!.id)).toBe(true);
      expect(manager.get(record.id)?.status).toBe("idle");
      expect(await kinds(manager, record.id)).toContain("session.activity_end");
      expect(await kinds(manager, record.id)).toContain("session.turn_end");
    } finally {
      await manager.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("Tool-Ende während der laufenden Hauptarbeit beendet den Zug nicht (BUG-0161)", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-activity-"));
    const registry = new AdapterRegistry();
    registry.register("persistent", persistentTurnAdapter);
    const { manager, db } = setup(registry, dir);
    try {
      const record = await manager.create({ adapter: "persistent", project: dir, prompt: "start" });
      // Hauptzug läuft weiter (turn("working"), kein idle) — wie ein Agent mitten in der Aufgabe.
      await manager.steer(record.id, { kind: "prompt", text: "LAUF_WEITER" });
      for (let i = 0; i < 100 && !(await kinds(manager, record.id)).includes("session.main_turn_start"); i++) {
        await new Promise((r) => setTimeout(r, 20));
      }
      // Provider-Tool-Aktivität: begin → end, während der Hauptzug weiterläuft.
      expect((await manager.activity(record.id, { id: "call_1", kind: "tool", state: "running", label: "grep" })).ok).toBe(true);
      expect((await manager.activity(record.id, { id: "call_1", kind: "tool", state: "completed" })).ok).toBe(true);
      // BUG-0161: Das Tool-Ende ist kein Zugende — Status bleibt working, kein turn_end.
      expect(manager.get(record.id)?.status).toBe("working");
      expect(await kinds(manager, record.id)).not.toContain("session.turn_end");
    } finally {
      await manager.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("Werkzeug-Aktivitäten im Hauptzug schließen den Lauf nicht — „Zug fertig“ genau einmal, mit dem Hauptzug (Nutzerfund 2026-11-15)", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-activity-"));
    const registry = new AdapterRegistry();
    // Persistenter Adapter (wie ACP/app-server): meldet jeden Tool-Call als
    // Aktivität. Zwischen zwei sequenziellen Tools ist das Register leer —
    // das ist eine Lücke, kein Laufende.
    const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const runTurn = async (ctx: Parameters<Adapter["start"]>[1]) => {
      ctx.turn?.("working");
      ctx.activity?.({ id: "tool:1", kind: "tool", state: "running", label: "Werkzeug eins" });
      await delay(40);
      ctx.activity?.({ id: "tool:1", kind: "tool", state: "completed", label: "Werkzeug eins" });
      await delay(300);
      ctx.activity?.({ id: "tool:2", kind: "tool", state: "running", label: "Werkzeug zwei" });
      await delay(40);
      ctx.activity?.({ id: "tool:2", kind: "tool", state: "completed", label: "Werkzeug zwei" });
      ctx.turn?.("idle");
    };
    registry.register("toolwork", () => ({
      id: "toolwork",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
      async start(_spec, ctx) {
        void runTurn(ctx); // der Zug läuft los — create() wartet nicht aufs Ende
        return { sessionId: ctx.sessionId };
      },
      async steer(_h, input, ctx) {
        if (input.kind === "prompt") await runTurn(ctx);
        return { ok: true };
      },
      async status() {
        return { state: "healthy" };
      },
      async stop() {},
    }));
    const { manager, db } = setup(registry, dir);
    try {
      const record = await manager.create({ adapter: "toolwork", project: dir, prompt: "arbeit" });
      // Nach dem Ende des ersten Werkzeugs (Register leer, Hauptzug läuft):
      // kein vorzeitiges Zugende, kein Flackern auf idle.
      const firstToolDone = async () => (await kinds(manager, record.id)).includes("session.activity_end");
      for (let i = 0; i < 200 && !(await firstToolDone()); i++) await new Promise((r) => setTimeout(r, 20));
      await new Promise((r) => setTimeout(r, 100));
      expect(manager.get(record.id)?.status, "Hauptzug läuft — Session bleibt working").toBe("working");
      expect((await kinds(manager, record.id)).filter((k) => k === "session.turn_end")).toHaveLength(0);
      // Das echte Zugende meldet genau ein turn_end — mit allem, was dazugehört.
      // BUG-0217: settle() setzt idle VOR dem turn_end-Event (Promise.then) —
      // auf das Ereignis warten, nicht auf den Status, sonst liest der Lauf
      // der Events zu früh (Hosted-Runner-Flake: Länge 0 statt 1).
      await waitFor(async () => (await kinds(manager, record.id)).some((k) => k === "session.turn_end"), "turn_end am echten Zugende");
      await waitFor(async () => (await kinds(manager, record.id)).some((k) => k === "session.main_turn_end"), "main_turn_end vorhanden");
      const all = await kinds(manager, record.id);
      expect(all.filter((k) => k === "session.turn_end")).toHaveLength(1);
      expect(all.indexOf("session.main_turn_end")).toBeLessThan(all.lastIndexOf("session.turn_end"));
      await waitFor(async () => manager.notifications().items.some((n) => n.kind === "session.turn_end"), "turn_end-Notification vorhanden");
      expect(manager.notifications().items.filter((n) => n.kind === "session.turn_end")).toHaveLength(1);
    } finally {
      await manager.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("Hub-Neustart (K7): offene Aktivitäten kommen aus dem JSONL zurück", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-activity-"));
    const registry = new AdapterRegistry();
    registry.register("persistent", persistentTurnAdapter);
    const dbPath = join(dir, "hub.db");
    const store = new EventStore(dir);
    {
      const db = new HubDatabase(dbPath);
      const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
      // BUG-0155-Kern: Der Zug ist fertig, nur die externe Arbeit hält die
      // Session `working` — nicht ein zur Crash-Zeit offener Zug (BUG-0165).
      const record = await manager.create({ adapter: "persistent", project: dir, prompt: "SOFORT_FERTIG" });
      await waitFor(() => manager.get(record.id)?.status === "idle", "idle nach fertigem Zug");
      await manager.registerActivity(record.id, "Diagnose-Unit");
      expect(manager.get(record.id)?.status).toBe("working");
      db.close(); // K7: Hard-Kill — kein graceful shutdown, die Unit läuft weiter
    }
    // Gleiche Daten (SQLite-Datei + JSONL), neuer Manager = Hub-Neustart.
    const db2 = new HubDatabase(dbPath);
    const manager2 = createSessionManager({ db: db2, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      await manager2.recoverAll();
      const [record] = manager2.list();
      expect(record?.status).toBe("working");
      const beginId = (await manager2.tail(record!.id, 0)).map((e) => (e.payload as { kind?: string; id?: string })).find((e) => e.kind === "session.activity_begin")?.id;
      expect(typeof beginId).toBe("string");
      // Ende nach dem Neustart wird angenommen und schließt den Lauf.
      expect(await manager2.endActivity(record!.id, beginId!, 0)).toBe(true);
      await waitFor(() => manager2.get(record!.id)?.status === "idle", "idle nach spätem Ende");
    } finally {
      await manager2.shutdown();
      db2.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

});

describe("Art der Aktivität im Register (ADR-0157)", () => {
  it("foldActivities übernimmt activityKind; ältere Einträge haben keine Art", async () => {
    const { foldActivities } = await import("../../../src/features/sessions/domain/activity-register.ts");
    const ev = (payload: Record<string, unknown>) => ({ ts: 1, payload }) as never;
    const open = foldActivities([
      ev({ kind: "session.activity_begin", id: "job:a", source: "external", label: "a", startedAt: "2026-12-21T10:00:00.000Z", activityKind: "job" }),
      ev({ kind: "session.activity_begin", id: "old", source: "external", label: "o", startedAt: "2026-12-21T10:00:00.000Z" }),
    ]);
    expect(open.get("job:a")?.kind).toBe("job");
    expect(open.get("old")?.kind).toBeUndefined();
  });
});
