/**
 * EPIC-P101 T101.21 — SessionContext/SessionAuth-Adapter und Route-Kontext.
 */
import { mkdtemp, rm } from "node:fs/promises";
import type { CommandsApi } from "../../src/features/commands/application/api.ts";
import { planCommand } from "../../src/features/commands/application/plan.ts";
import { createSkillsFeature } from "../../src/features/skills/index.ts";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { basicFeatures, type Adapter, type SessionRecord } from "@ancientvoid/contracts";
import { HubDatabase } from "../../src/composition/db.ts";
import { EventStore } from "../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../src/platform/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import {
  sessionAuthFrom,
  sessionContextFrom,
} from "../../src/shared/session/index.ts";
import { createRouteContext } from "../../src/route-context.ts";
import { createSessionManager } from "../../../../packages/core/test/support/session-manager.ts";
import { TokenService } from "../../src/features/identity/infrastructure/tokens.ts";
import { wireDiagnostics } from "../../src/composition/diagnostics.ts";

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

function idleAdapter(): Adapter {
  return {
    id: "idle",
    version: "0.0.1",
    capabilities: () => ({
      reasoning: false,
      tools: false,
      cost: false,
      steer: true,
      usage: false,
      nativeDiscovery: "none",
      nativeResume: "none",
      features: basicFeatures({ followUp: true, interrupt: true }),
    }),
    async start(_s, ctx) {
      return { sessionId: ctx.sessionId };
    },
    async steer() {
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

const sample = {
  id: "s1",
  adapter: "idle",
  project: "/tmp/p",
  status: "idle",
  worktreeSha: null,
} as SessionRecord;

describe("T101.21 SessionContext (shared/session Port)", () => {
  it("leitet get/workdirOf vom SessionManager ab", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-p101-session-ctx-"));
    dirs.push(dir);
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("idle", () => idleAdapter());
    const manager = createSessionManager({
      db,
      events: new EventStore(dir),
      adapters: registry,
      workers: new ProcessRunner(),
    });
    try {
      const rec = await manager.create({ adapter: "idle", project: dir });
      const port = sessionContextFrom(manager);
      expect(port.get(rec.id)?.id).toBe(rec.id);
      expect(port.list().map((s) => s.id)).toContain(rec.id);
      expect(port.workdirOf(rec.id)).toBe(dir);
      expect(port.require(rec.id).project).toBe(dir);
      expect(port.get("missing")).toBeUndefined();
    } finally {
      await manager.shutdown();
    }
  });

  it("legt SessionContext und SessionAuth in createRouteContext", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-p101-route-session-"));
    dirs.push(dir);
    const db = new HubDatabase(":memory:");
    const tokens = new TokenService(db);
    const issued = tokens.issue("phone");
    const registry = new AdapterRegistry();
    registry.register("idle", () => idleAdapter());
    const manager = createSessionManager({
      db,
      events: new EventStore(dir),
      adapters: registry,
      workers: new ProcessRunner(),
    });
    try {
      const rec = await manager.create({ adapter: "idle", project: dir });
      const ctx = createRouteContext({
        db, tokens, diagnostics: wireDiagnostics(db),
        registry,
        // EPIC-P106 T106.20: RouteDeps verlangt die Planer-API — hier mit offenem Tor (kein Modell im Spiel).
        skills: createSkillsFeature({ projectRoots: [] }),
    commands: {
          planCommand: (text, context, data, opts) => planCommand(text, context, data, { ...opts }),
          hintergrundAnfrage: (_m, _u, _i, _w, ausführen) => ausführen(),
        } satisfies CommandsApi,
      }, manager);
      expect(ctx.session.get(rec.id)?.id).toBe(rec.id);
      expect(ctx.session.workdirOf(rec.id)).toBe(dir);
      expect(ctx.sessionAuth.verify(issued.token)).toBe(true);
      expect(ctx.sessionAuth.identify(issued.token)?.label).toBe("phone");
      expect(sessionAuthFrom(tokens).verify("bad")).toBe(false);
    } finally {
      await manager.shutdown();
    }
  });

  it("Fake-Port genügt für Lesepfade ohne SessionManager", () => {
    const port = sessionContextFrom({
      get: (id) => (id === "s1" ? sample : undefined),
      list: () => [sample],
      require: (id) => {
        if (id !== "s1") throw new Error("missing");
        return sample;
      },
      workdirOf: (id) => (id === "s1" ? "/tmp/p" : undefined),
      hasLiveWorker: async () => false,
      openActivities: () => [],
      subscribe: () => () => undefined,
      subscribeFrames: () => () => undefined,
      tail: async () => [],
    });
    expect(port.get("s1")?.project).toBe("/tmp/p");
    expect(port.workdirOf("s1")).toBe("/tmp/p");
    expect(port.list()).toHaveLength(1);
  });
});
