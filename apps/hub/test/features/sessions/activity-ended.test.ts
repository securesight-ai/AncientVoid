import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SideStatusEndedStory } from "@ancientvoid/contracts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import type { SessionsService } from "../../../src/features/sessions/application/sessions-service.ts";
import { persistentTurnAdapter, setup, waitFor } from "./activity-register.support.ts";

/**
 * EPIC-P123 T123.7 / ADR-0161 (AC-P123-14): Ein beendeter Lauf bleibt mit Ergebnis und Dauer im Register
 * der Session stehen, bis ein neuer beginnt — im Lauf wie nach einem Neustart (K7: aus dem Journal gefaltet).
 */
async function idleSession(manager: SessionsService, project: string): Promise<string> {
  const record = await manager.create({ adapter: "persistent", project, prompt: "start" });
  await manager.steer(record.id, { kind: "prompt", text: "mach" });
  await waitFor(() => manager.get(record.id)?.status === "idle", "idle nach Zug ohne Aktivität");
  return record.id;
}

async function cleanup(manager: SessionsService, db: HubDatabase, dir: string): Promise<void> {
  await manager.shutdown();
  db.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

describe("Ende-Geschichten im Register (ADR-0161)", () => {
  it("ein Ende trägt Art, Name und Start vom Begin sowie Ergebnis und Zeitpunkt vom Ende; ein neuer Begin leert die Liste", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-ended-"));
    const registry = new AdapterRegistry();
    registry.register("persistent", persistentTurnAdapter);
    const { manager, db } = setup(registry, dir);
    try {
      const id = await idleSession(manager, dir);
      expect((await manager.activity(id, { id: "build", kind: "job", state: "running", label: "Build läuft" })).ok).toBe(true);
      expect(manager.endedActivities(id)).toEqual([]);
      // Das Ende meldet anderen Namen und andere Art — Art und Name kommen vom Start.
      expect((await manager.activity(id, { id: "build", kind: "agent", state: "completed", label: "Build fertig" })).ok).toBe(true);
      const [ended] = manager.endedActivities(id);
      expect(ended).toMatchObject({ id: "job:build", kind: "background", label: "Build läuft", code: 0 });
      expect(Date.parse(ended!.endedAt) - Date.parse(ended!.startedAt)).toBeGreaterThanOrEqual(0);
      expect(manager.get(id)?.status).toBe("idle");

      expect((await manager.activity(id, { id: "watch", kind: "job", state: "running", label: "Watch" })).ok).toBe(true);
      expect(manager.endedActivities(id)).toEqual([]); // ein neuer Lauf beginnt
      expect((await manager.activity(id, { id: "watch", kind: "job", state: "failed", label: "Watch" })).ok).toBe(true);
      expect(manager.endedActivities(id)).toMatchObject([{ id: "job:watch", label: "Watch", code: 1 }]);
      expect(manager.get(id)?.status).toBe("error");
    } finally {
      await cleanup(manager, db, dir);
    }
  });

  it("höchstens fünf Ende-Geschichten aus gleichzeitig laufender Arbeit: das älteste Ende fällt weg; ein Subagent endet als Sub-Agents", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-ended-"));
    const registry = new AdapterRegistry();
    registry.register("persistent", persistentTurnAdapter);
    const { manager, db } = setup(registry, dir);
    try {
      const id = await idleSession(manager, dir);
      // Jeder Begin leert die Liste — mehrere Ergebnisse entstehen nur aus Arbeit, die zugleich offen ist.
      const jobs = [];
      for (const label of ["Lauf eins", "Lauf zwei", "Lauf drei", "Lauf vier", "Lauf fünf"]) jobs.push((await manager.registerActivity(id, label))!.id);
      expect((await manager.activity(id, { id: "explore", kind: "agent", state: "running", label: "Explore" })).ok).toBe(true);
      expect(manager.endedActivities(id)).toEqual([]);
      for (const jobId of jobs) expect(await manager.endActivity(id, jobId)).toBe(true);
      expect(manager.openActivities(id).map((x) => x.id)).toEqual(["job:explore"]);
      expect((await manager.activity(id, { id: "explore", kind: "agent", state: "failed", label: "Explore" })).ok).toBe(true);
      expect(manager.get(id)?.status).toBe("error"); // der fehlgeschlagene Lauf ist kein sauberer Abschluss (BUG-0155)
      expect(manager.endedActivities(id).map((x) => [x.label, x.kind, x.code])).toEqual([
        ["Lauf zwei", "background", 0],
        ["Lauf drei", "background", 0],
        ["Lauf vier", "background", 0],
        ["Lauf fünf", "background", 0],
        ["Explore", "subagents", 1],
      ]);
    } finally {
      await cleanup(manager, db, dir);
    }
  });

  it("Werkzeugarbeit des Zuges ist kein Nebenlauf: kein Ende-Eintrag, leert die Liste nicht", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-ended-"));
    const registry = new AdapterRegistry();
    registry.register("persistent", persistentTurnAdapter);
    const { manager, db } = setup(registry, dir);
    try {
      const id = await idleSession(manager, dir);
      await manager.activity(id, { id: "job:build", kind: "job", state: "running", label: "Build" });
      await manager.activity(id, { id: "job:build", kind: "job", state: "completed" });
      expect(manager.endedActivities(id)).toHaveLength(1);
      await manager.activity(id, { id: "tool:Read", kind: "tool", state: "running", label: "Read" });
      await manager.activity(id, { id: "tool:Read", kind: "tool", state: "completed" });
      expect(manager.endedActivities(id)).toHaveLength(1);
      expect(manager.openActivities(id)).toEqual([]);
      // Ein spätes Ende einer alten Id streut nicht (ADR-0074) und verändert die Liste nicht.
      expect(await manager.endActivity(id, "job:build", 0)).toBe(false);
      expect(manager.endedActivities(id)).toHaveLength(1);
    } finally {
      await cleanup(manager, db, dir);
    }
  });

  it("nach einem Neustart stehen dieselben Ende-Geschichten, offene Arbeit bleibt offen, ein spätes Ende reiht sich ein (K7)", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-ended-"));
    const registry = new AdapterRegistry();
    registry.register("persistent", persistentTurnAdapter);
    const dbPath = join(dir, "hub.db");
    const store = new EventStore(dir);
    let sessionId: string;
    let watch: string;
    let before: readonly SideStatusEndedStory[];
    {
      const db = new HubDatabase(dbPath);
      const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
      sessionId = await idleSession(manager, dir);
      const diagnose = (await manager.registerActivity(sessionId, "Diagnose"))!.id;
      watch = (await manager.registerActivity(sessionId, "Läuft weiter"))!.id;
      expect(await manager.endActivity(sessionId, diagnose, 0)).toBe(true);
      before = manager.endedActivities(sessionId);
      expect(before.map((x) => [x.label, x.code])).toEqual([["Diagnose", 0]]);
      db.close(); // K7: Hard-Kill — die externe Arbeit läuft außerhalb weiter
    }
    const db2 = new HubDatabase(dbPath);
    const manager2 = createSessionManager({ db: db2, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      await manager2.recoverAll();
      expect(manager2.endedActivities(sessionId)).toEqual(before);
      expect(manager2.openActivities(sessionId).map((x) => x.id)).toEqual([watch]);
      // Das späte Ende der überlebenden Arbeit reiht sich hinter den gefalteten Stand.
      expect(await manager2.endActivity(sessionId, watch, 3)).toBe(true);
      expect(manager2.endedActivities(sessionId).map((x) => [x.label, x.code])).toEqual([["Diagnose", 0], ["Läuft weiter", 3]]);
    } finally {
      await cleanup(manager2, db2, dir);
    }
  });
});
