import { createApprovalService } from "../src/features/approvals/index.ts";
import { describe, expect, it } from "vitest";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HubDatabase } from "../src/composition/db.ts";
import { EventStore } from "../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { createHubApp } from "../src/composition/app.ts";
import { createSessionManager } from "./support/session-manager.ts";
import { wireIdentity } from "../src/composition/identity.ts";
import { hubAppDeps } from "./support/hub-app-deps.ts";

describe("hub server — budget top-up (T2.7)", () => {
  async function buildApp(withApprovals: boolean) {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-srv-budget-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, {});
    const approvals = withApprovals ? createApprovalService(db, 60_000) : undefined;
    const sessions = createSessionManager({
                                          db: db,
                                          events: store,
                                          adapters: registry,
                                          workers: new ProcessRunner(),
                                          approvals: approvals,
                                        });
    const tokens = wireIdentity(db).tokens;
    const app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      ...(approvals ? { approvals } : {}),
    }));
    return { app, tokens, cleanup: () => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
  }

  it("without approvals configured, applies a budget change immediately", async () => {
    const { app, tokens, cleanup } = await buildApp(false);
    try {
      const deviceToken = tokens.issue("d").token;
      const created = await app.inject({
        method: "POST",
        url: "/api/sessions",
        headers: { authorization: `Bearer ${deviceToken}` },
        payload: { adapter: "dummy", project: "/tmp", budgetUsd: 1 },
      });
      const { id } = created.json() as { id: string };
      const res = await app.inject({
        method: "POST",
        url: `/api/sessions/${id}/budget`,
        headers: { authorization: `Bearer ${deviceToken}` },
        payload: { budgetUsd: 10 },
      });
      expect(res.statusCode).toBe(200);
      const session = await app.inject({
        method: "GET",
        url: `/api/sessions/${id}`,
        headers: { authorization: `Bearer ${deviceToken}` },
      });
      expect((session.json() as { budgetUsd: number }).budgetUsd).toBe(10);
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });

  it("with approvals configured, requires a reason and only applies after real approval", async () => {
    const { app, tokens, cleanup } = await buildApp(true);
    try {
      const deviceToken = tokens.issue("d").token;
      const created = await app.inject({
        method: "POST",
        url: "/api/sessions",
        headers: { authorization: `Bearer ${deviceToken}` },
        payload: { adapter: "dummy", project: "/tmp", budgetUsd: 1 },
      });
      const { id } = created.json() as { id: string };
      const request = await app.inject({
        method: "POST",
        url: `/api/sessions/${id}/budget`,
        headers: { authorization: `Bearer ${deviceToken}` },
        payload: { budgetUsd: 10 },
      });
      expect(request.statusCode).toBe(422); // pending, not applied yet
      const pending = (
        await app.inject({
          method: "GET",
          url: "/api/approvals?status=pending",
          headers: { authorization: `Bearer ${deviceToken}` },
        })
      ).json() as { id: string; reasonRequired: boolean; action: string }[];
      expect(pending[0]!.action).toBe("budget.increase");
      expect(pending[0]!.reasonRequired).toBe(true);

      const withoutReason = await app.inject({
        method: "POST",
        url: `/api/approvals/${pending[0]!.id}/decide`,
        headers: { authorization: `Bearer ${deviceToken}` },
        payload: { decision: "approve" },
      });
      expect(withoutReason.statusCode).toBe(422); // AC-P2-5: no reason, no approval

      const decide = await app.inject({
        method: "POST",
        url: `/api/approvals/${pending[0]!.id}/decide`,
        headers: { authorization: `Bearer ${deviceToken}` },
        payload: { decision: "approve", reason: "mehr Budget für Debugging" },
      });
      expect(decide.statusCode).toBe(200);

      const session = await app.inject({
        method: "GET",
        url: `/api/sessions/${id}`,
        headers: { authorization: `Bearer ${deviceToken}` },
      });
      expect((session.json() as { budgetUsd: number }).budgetUsd).toBe(10);
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });
});

describe("hub server — POST /api/prompt-optimizer/feedback (T3.9)", () => {
  it("501s when no dataDir is configured", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-srv-optfb-501-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, {});
    const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    const tokens = wireIdentity(db).tokens;
    const app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false } }));
    try {
      const token = tokens.issue("d").token;
      const res = await app.inject({
        method: "POST",
        url: "/api/prompt-optimizer/feedback",
        headers: { authorization: `Bearer ${token}` },
        payload: { adapter: "claude", project: "/tmp", original: "x", enhanced: "y", decision: "accepted", latencyMs: 1 },
      });
      expect(res.statusCode).toBe(501);
    } finally {
      await app.close().catch(() => undefined);
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("really writes a local JSONL entry when dataDir is configured — real file, no mock", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-srv-optfb-"));
    const dataDir = await mkdtemp(join(tmpdir(), "ancientvoid-srv-optfb-data-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, {});
    const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    const tokens = wireIdentity(db).tokens;
    const app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      dataDir,
    }));
    try {
      const token = tokens.issue("d").token;
      const res = await app.inject({
        method: "POST",
        url: "/api/prompt-optimizer/feedback",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          adapter: "claude",
          project: "/tmp",
          original: "mach das besser",
          enhanced: "Ziel: ...",
          decision: "rejected",
          latencyMs: 3000,
        },
      });
      expect(res.statusCode).toBe(200);
      const raw = await readFile(join(dataDir, "prompt-optimizer-feedback.jsonl"), "utf8");
      const entry = JSON.parse(raw.trim());
      expect(entry.decision).toBe("rejected");
      expect(entry.original).toBe("mach das besser");
    } finally {
      await app.close().catch(() => undefined);
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      await rm(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});

describe("hub server — session attachCmd (real user request 2026-09-19: same session on desktop + phone)", () => {
  it("omits attachCmd when the hub isn't tmux-backed — the default test setup (ProcessRunner)", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-srv-attach-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 1, autoStopAfterEvents: 1 });
    const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    const tokens = wireIdentity(db).tokens;
    const token = tokens.issue("t").token;
    // workerRunnerKind omitted — exactly what main.ts passes for a real
    // ProcessRunner fallback (runner.kind === "process").
    const app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false } }));
    try {
      const record = await sessions.create({ adapter: "dummy", project: dir });
      const res = await app.inject({ method: "GET", url: `/api/sessions/${record.id}`, headers: { authorization: `Bearer ${token}` } });
      expect(res.json().attachCmd).toBeUndefined();
    } finally {
      await app.close().catch(() => undefined);
      await sessions.shutdown().catch(() => undefined);
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("includes the real tmux attach command only when the runner lists a live worker", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-srv-attach-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 1, autoStopAfterEvents: 1 });
    const listed = new Set<string>();
    const runner = new ProcessRunner();
    const sessions = createSessionManager({
                                          db: db,
                                          events: store,
                                          adapters: registry,
                                          workers: {
      kind: "process",
      isAvailable: () => runner.isAvailable(),
      spawn: (spec) => runner.spawn(spec),
      list: async () => [...listed].map((name) => ({ name, fullName: `ancientvoid-${name}` })),
      killByName: async () => undefined,
      reapOrphans: async () => [],
    },
                                        });
    const tokens = wireIdentity(db).tokens;
    const token = tokens.issue("t").token;
    // ADR-0011: the tmux flag alone is not a pane. CI often has no tmux
    // (ADR-0002), so the route asks the runner whether this session is listed.
    const app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false }, workerRunnerKind: "tmux" }));
    try {
      const record = await sessions.create({ adapter: "dummy", project: dir });
      const hidden = await app.inject({ method: "GET", url: `/api/sessions/${record.id}`, headers: { authorization: `Bearer ${token}` } });
      expect(hidden.json().attachCmd).toBeUndefined();
      listed.add(record.id);
      const res = await app.inject({ method: "GET", url: `/api/sessions/${record.id}`, headers: { authorization: `Bearer ${token}` } });
      expect(res.json().attachCmd).toBe(`tmux attach -t ancientvoid-${record.id}`);

      const list = await app.inject({ method: "GET", url: "/api/sessions", headers: { authorization: `Bearer ${token}` } });
      expect(list.json()[0].attachCmd).toBe(`tmux attach -t ancientvoid-${record.id}`);

      await sessions.stop(record.id);
      const afterStop = await app.inject({ method: "GET", url: `/api/sessions/${record.id}`, headers: { authorization: `Bearer ${token}` } });
      // A stopped session's real tmux pane is gone (TmuxRunner kills it on
      // stop) — showing an attach command for it would point at nothing.
      expect(afterStop.json().attachCmd).toBeUndefined();
    } finally {
      await app.close().catch(() => undefined);
      await sessions.shutdown().catch(() => undefined);
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
