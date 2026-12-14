import { createApprovalService } from "../../hub/src/features/approvals/index.ts";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { SessionsService as SessionManager } from "../../hub/src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../hub/src/composition/db.ts";
import { EventStore } from "../../hub/src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../hub/src/composition/adapter-registry.ts";
import { wireIdentity } from "../../hub/src/composition/identity.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { createHubApp } from "@ancientvoid/hub";
import { hubAppDeps } from "../../../apps/hub/test/support/hub-app-deps.ts";
import { buildGatewayServer } from "../src/server.ts";
import { createSessionManager } from "../../../apps/hub/test/support/session-manager.ts";


/**
 * T4.6: hub_exec against a REAL running hub (real HTTP, real
 * SessionManager, real ApprovalService when configured), driven through a
 * REAL MCP client (Client + InMemoryTransport, the same public API a real
 * MCP-speaking agent would use) — not a mocked fetch, not a reach into
 * McpServer internals. Proves the gateway is exactly as privileged as any
 * other authenticated device, no more: a write-class operation against an
 * approval-gated hub comes back "pending approval" through the gateway
 * exactly like it would through hubctl or the PWA, never bypassed.
 */
describe("gateway-mcp hub_exec — real hub, real HTTP, real MCP client", () => {
  let app: FastifyInstance;
  let baseUrl: string;
  let token: string;
  let dir: string;
  let sessions: SessionManager;
  let client: Client;
  let humanToken: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-gw-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, {});
    const approvals = createApprovalService(db, 60_000);
    sessions = createSessionManager({
      db,
      events: store,
      adapters: registry,
      workers: new ProcessRunner(),
      approvals,
      toolPermissions: { approvals, timeoutMs: 60_000 },
    });
    const tokens = wireIdentity(db).tokens;
    // T7.4: the gateway runs with an agent token — reads freely, requests writes.
    token = tokens.issue("agent:gateway-test").token;
    humanToken = tokens.issue("pixel").token;
    app = await createHubApp(hubAppDeps({ db, session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false }, approvals, projectRoots: [dir] }));
    await app.listen({ port: 0, host: "127.0.0.1" });
    baseUrl = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;

    const server = buildGatewayServer({ baseUrl, token });
    client = new Client({ name: "test-client", version: "0.0.1" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  });

  afterAll(async () => {
    await client.close().catch(() => undefined);
    await app.close().catch(() => undefined);
    await sessions.shutdown().catch(() => undefined);
    await rm(dir, { recursive: true, force: true });
  });

  function textOf(result: Awaited<ReturnType<Client["callTool"]>>): string {
    const content = result.content as { type: string; text: string }[];
    return content[0]!.text;
  }

  it("hub_search finds a real operation by keyword", async () => {
    const result = await client.callTool({ name: "hub_search", arguments: { query: "diff" } });
    const matches = JSON.parse(textOf(result));
    expect(matches.some((m: { id: string }) => m.id === "sessions.diff")).toBe(true);
  });

  it("hub_describe returns a real JSON schema for a found operation", async () => {
    const result = await client.callTool({ name: "hub_describe", arguments: { op: "sessions.steer_prompt" } });
    const described = JSON.parse(textOf(result));
    expect(described.class).toBe("write");
    expect(described.argsSchema.required).toContain("sessionId");
    expect(described.argsSchema.required).toContain("text");
  });

  it("hub_exec really lists a real, freshly created session — a genuine round trip against the real hub", async () => {
    // No create op is exposed through the gateway (see operations.ts's
    // own doc comment for why) — create directly, then use hub_exec for
    // the real read operation.
    const record = await sessions.create({ adapter: "dummy", project: dir });

    const result = await client.callTool({ name: "hub_exec", arguments: { op: "sessions.list", args_json: "{}" } });
    const list = JSON.parse(textOf(result));
    expect(list.some((s: { id: string }) => s.id === record.id)).toBe(true);
  });

  it("hub_exec on a write-class operation returns the real 'pending approval' response — never bypasses ADR-0007's gate", async () => {
    const record = await sessions.create({ adapter: "dummy", project: dir });

    const result = await client.callTool({
      name: "hub_exec",
      arguments: { op: "sessions.steer_prompt", args_json: JSON.stringify({ sessionId: record.id, text: "refactor everything" }) },
    });
    const body = JSON.parse(textOf(result)) as { ok: boolean; detail?: string };
    expect(body.ok).toBe(false);
    expect(body.detail).toMatch(/pending approval/);

    const pending = await client.callTool({
      name: "hub_exec",
      arguments: { op: "approvals.list", args_json: JSON.stringify({ status: "pending" }) },
    });
    const approvalsList = JSON.parse(textOf(pending));
    expect(approvalsList.some((a: { action: string }) => a.action === "steer.prompt")).toBe(true);
  });

  it("hub_exec rejects invalid arguments before ever reaching the hub", async () => {
    const result = await client.callTool({ name: "hub_exec", arguments: { op: "sessions.get", args_json: "{}" } });
    expect(result.isError).toBe(true);
    expect(JSON.parse(textOf(result)).error).toBe("argument validation failed");
  });

  it("hub_exec on an unknown operation is a named error, not a crash", async () => {
    const result = await client.callTool({ name: "hub_exec", arguments: { op: "does.not.exist", args_json: "{}" } });
    expect(result.isError).toBe(true);
    expect(JSON.parse(textOf(result)).error).toMatch(/unknown operation/);
  });

  it("T7.4: an agent's hub_exec sessions.create comes back as a pending approval; only a human's decision starts it", async () => {
    const before = sessions.list().length;
    const result = await client.callTool({ name: "hub_exec", arguments: { op: "sessions.create", args_json: JSON.stringify({ adapter: "dummy", project: dir, prompt: "vom Agenten" }) } });
    const body = JSON.parse(textOf(result)) as { ok: boolean; detail: string; approvalId: string };
    expect(body).toMatchObject({ ok: false, detail: expect.stringMatching(/^pending approval /) });
    expect(sessions.list()).toHaveLength(before);
    const decide = await fetch(`${baseUrl}/api/approvals/${body.approvalId}/decide`, { method: "POST", headers: { authorization: `Bearer ${humanToken}`, "content-type": "application/json" }, body: JSON.stringify({ decision: "approve" }) });
    expect(decide.status).toBe(200);
    expect(sessions.list()).toHaveLength(before + 1);
  });
});
