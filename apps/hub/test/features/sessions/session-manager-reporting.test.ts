import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { createSessionManager, buildSessionSummary } from "../../support/session-manager.ts";
import { makeManager, waitFor } from "./session-manager.support.ts";

/** T4.1/ADR-0009: reportingSinks wiring. Separate describe block — these
 * tests care about stop()'s digest dispatch, not general lifecycle. */
describe("SessionManager — reporting sink dispatch (T4.1, ADR-0009)", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-sm-digest-"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("stop() calls every configured sink with a real, quote-grounded SessionSummary", async () => {
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 1, autoStopAfterEvents: 1 });
    const received: unknown[] = [];
    const sink = async (summary: unknown) => {
      received.push(summary);
    };
    const manager = createSessionManager({
                                         db: db,
                                         events: store,
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                         dailyCapUsd: null,
                                         reportingSinks: [sink], sessionSummary: buildSessionSummary,
                                       });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir });
      await manager.stop(record.id);
      await waitFor(async () => received.length === 1);
      const summary = received[0] as { sessionId: string; archiveRef: string; lessons: { text: string }[] };
      expect(summary.sessionId).toBe(record.id);
      expect(summary.archiveRef).toBe(`sessions/${record.id}/events.jsonl`);
      // "session.created"/"session.started" aren't digest-worthy (see
      // digest.test.ts) but "session.stopped" itself isn't either — real
      // proof this is rule-based extraction, not "every event is a lesson".
      expect(summary.lessons.length).toBe(0);
    } finally {
      await manager.shutdown();
    }
  });

  it("a throwing sink never breaks stop() — the error becomes a visible system event instead", async () => {
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 1, autoStopAfterEvents: 1 });
    const badSink = async () => {
      throw new Error("webhook unreachable");
    };
    const manager = createSessionManager({
                                         db: db,
                                         events: store,
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                         dailyCapUsd: null,
                                         reportingSinks: [badSink], sessionSummary: buildSessionSummary,
                                       });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir });
      const ack = await manager.stop(record.id);
      expect(ack.ok).toBe(true); // stop() itself must succeed regardless
      await waitFor(async () => {
        const events = await manager.tail(record.id, 0);
        return events.some((e) => (e.payload as { kind?: string }).kind === "session.digest_sink_failed");
      });
      const events = await manager.tail(record.id, 0);
      const failure = events.find((e) => (e.payload as { kind?: string }).kind === "session.digest_sink_failed");
      expect((failure!.payload as { error?: string }).error).toContain("webhook unreachable");
    } finally {
      await manager.shutdown();
    }
  });

  it("an empty reportingSinks array (the default) never touches the store — exact pre-T4.1 behavior", async () => {
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 1, autoStopAfterEvents: 1 });
    const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir });
      await manager.stop(record.id);
      await new Promise((r) => setTimeout(r, 50));
      const events = await manager.tail(record.id, 0);
      expect(events.some((e) => (e.payload as { kind?: string }).kind?.startsWith("session.digest"))).toBe(false);
    } finally {
      await manager.shutdown();
    }
  });

  it("T5.10: puts the extends chain in the prompt and reapplies it after recovery", async () => {
    const root = await mkdtemp(join(dir, "chain-"));
    const project = join(root, "proj");
    await mkdir(join(root, ".claude", "skills", "task"), { recursive: true });
    await writeFile(join(root, ".claude", "skills", "task", "SKILL.md"), "---\nname: task\ndescription: form\n---\nFORM\n");
    await mkdir(join(project, ".claude", "skills", "neon"), { recursive: true });
    await writeFile(
      join(project, ".claude", "skills", "neon", "SKILL.md"),
      "---\nname: neon\ndescription: look\nextends: task\n---\nDELTA\n",
    );

    const seen: string[] = [];
    const open = (dbName: string) => {
      const db = new HubDatabase(join(dir, dbName));
      const store = new EventStore(dir);
      const registry = new AdapterRegistry();
      registry.register(
        "dummy",
        (config) => {
          const inner = createDummy(config);
          return {
            ...inner,
            start: async (spec, ctx) => {
              seen.push(spec.prompt ?? "");
              return inner.start(spec, ctx);
            },
          };
        },
        { eventsPerSecond: 1, autoStopAfterEvents: 1 },
      );
      return { manager: createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() }), store };
    };

    const first = open("chain.db");
    let secondManager: SessionManager | undefined;
    try {
      const record = await first.manager.create({
        adapter: "dummy",
        project,
        prompt: "hello",
        args: { skill: "neon" },
      });
      expect(seen[0]).toContain("FORM");
      expect(seen[0]).toContain("DELTA");
      expect(seen[0]?.indexOf("FORM")).toBeLessThan(seen[0]?.indexOf("DELTA") ?? -1);
      expect(seen[0]?.endsWith("hello")).toBe(true);
      await waitFor(async () => {
        const events = await first.manager.tail(record.id, 0);
        return events.some((e) => e.summary === "dummy: auto-stop reached");
      });
      const created = (await first.manager.tail(record.id, 0)).find(
        (e) => (e.payload as { kind?: string }).kind === "session.created",
      );
      expect((created?.payload as { args?: { skillChain?: string[] } }).args?.skillChain).toEqual(["task", "neon"]);
      const chainEvent = (await first.manager.tail(record.id, 0)).find(
        (e) => (e.payload as { kind?: string }).kind === "session.skill_chain",
      );
      expect(chainEvent?.summary).toBe("Skills task → neon");
      expect(JSON.stringify(chainEvent?.payload)).not.toContain("FORM");
      await first.store.flush();

      const second = open("chain.db");
      secondManager = second.manager;
      await second.manager.recoverAll();
      const ack = await second.manager.steer(record.id, { kind: "prompt", text: "again" });
      expect(ack.ok).toBe(true);
      // Nach der K7-Recovery (ADR-0050) hat eine beendete Session kein
      // Adapter-Handle mehr — der Prompt geht als Neustart raus, nicht als
      // steer-Event. Was beim Adapter ankam, steht in seen (start-Wrapper):
      // die Skill-Kette muss wieder davorstehen.
      // BUG-0302: `ack.ok` bestätigt nur die Annahme — auf die Ankunft beim Adapter warten, nicht raten.
      await waitFor(async () => (seen.at(-1) ?? "").endsWith("again"));
      const text = seen.at(-1) ?? "";
      expect(text).toContain("FORM");
      expect(text).toContain("DELTA");
      expect(text.endsWith("again")).toBe(true);
    } finally {
      await secondManager?.shutdown();
    }
  });

  it("continues a stopped session using the provider id from the worker log", async () => {
    const { manager } = makeManager(dir, { eventsPerSecond: 1, autoStopAfterEvents: 1 });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir, prompt: "first" });
      await manager.stop(record.id);
      expect(manager.get(record.id)?.status).toBe("stopped");
      await mkdir(join(dir, "workers"), { recursive: true });
      await writeFile(join(dir, "workers", `ancientvoid-${record.id}.log`), '{"sessionID":"ses_kept"}\n');
      const ack = await manager.steer(record.id, { kind: "prompt", text: "weiter" });
      expect(ack.ok).toBe(true);
      expect(manager.get(record.id)?.status).toBe("working");
      expect(manager.get(record.id)?.nativeSessionId).toBe("ses_kept");
      const events = await manager.tail(record.id, 0);
      expect(events.some((e) => (e.payload as { kind?: string }).kind === "session.continued")).toBe(true);
    } finally {
      await manager.shutdown();
    }
  });
});
