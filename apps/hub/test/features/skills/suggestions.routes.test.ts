import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { basicFeatures, type Adapter, type AdapterContext, type SessionRecord, SkillSuggestionDismiss, SkillSuggestionsView, skillSuggestionDismissPath, skillSuggestionsPath } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { SettingsStore } from "../../../src/features/sessions/infrastructure/settings-store.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";

/** EPIC-P114 T114.8: GET /api/skills/suggestions und POST /api/skills/suggestions/dismiss — Inhalt, Pfadschutz, Policy. */
describe("skill suggestions routes", () => {
  let dir: string;
  let app: FastifyInstance;
  let sessions: SessionManager;
  let store: EventStore;
  let human: string;
  let agent: string;

  async function call(method: "GET" | "POST", url: string, token: string, payload?: unknown) {
    const res = await app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(payload !== undefined ? { payload: payload as object } : {}) });
    return { status: res.statusCode, body: res.json() as Record<string, unknown> };
  }
  const list = (token: string, project = dir) => call("GET", `${skillSuggestionsPath}?project=${encodeURIComponent(project)}`, token);

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-skill-suggestions-"));
    const db = new HubDatabase(":memory:");
    const tokens = new TokenService(db);
    const contexts: AdapterContext[] = [];
    const adapter: Adapter = {
      id: "rec",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures() }),
      start: async (_spec, ctx) => {
        contexts.push(ctx);
        return { sessionId: ctx.sessionId };
      },
      steer: async () => ({ ok: true }),
      status: async () => ({ state: "healthy" }),
      stop: async () => {},
    };
    const registry = new AdapterRegistry();
    registry.register("rec", () => adapter);
    store = new EventStore(dir);
    sessions = createSessionManager({ db, events: store, adapters: registry, workers: new ProcessRunner() });
    app = await createHubApp(
      hubAppDeps({ session: sessions, db, tokens, registry, auth: { tokens, enforceTailnetIdentity: false }, settings: new SettingsStore(db), projectRoots: [dir] }),
    );
    human = tokens.issue("pixel").token;
    agent = tokens.issue("agent:mcp").token;

    // Zwei Sessions im Projekt; die erste läuft die Folge zweimal, die zweite einmal.
    const created: SessionRecord[] = [];
    for (const prompt of ["erst", "zweit"]) {
      created.push(
        await sessions.create({ adapter: "rec", project: dir, workspaceMode: "direct", prompt, ...(created.length > 0 ? { confirmSharedFolder: true } : {}) }, undefined, { allowSecrets: true }),
      );
    }
    const say = (ctx: AdapterContext, id: string, command: string) => {
      ctx.emit({ type: "tool_use", summary: "tool_use", payload: { id, name: "Bash", input: { command } } });
      ctx.emit({ type: "tool_result", summary: "tool_result", payload: { toolUseId: id, content: "ok" } });
    };
    for (const [i, id] of ["a1", "a2", "a3", "a4"].entries()) say(contexts[0]!, id, i % 2 === 0 ? "npm run lint" : "npm test");
    say(contexts[1]!, "b1", "npm run lint");
    say(contexts[1]!, "b2", "npm test");
    // Die Schreibkette der Journale leeren: erst dann lesen die Vorschläge die Aufrufe.
    for (const record of created) await store.flush(record.id);
  }, 60_000);

  afterAll(async () => {
    await sessions.shutdown();
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("listet die wiederkehrende Folge aus den Journalen des Projekts, in der Form des Vertrags", async () => {
    for (const session of sessions.list()) {
      await expect.poll(async () => (await store.replay(session.id)).filter((event) => event.type === "tool_use").length).toBeGreaterThan(0);
    }
    const res = await list(human);
    expect(res.status).toBe(200);
    expect(SkillSuggestionsView.parse(res.body)).toMatchObject({
      project: dir,
      scannedSessions: 2,
      suggestions: [{ id: expect.stringMatching(/^[0-9a-f]{64}$/), commands: ["npm run lint", "npm test"], hits: 3, sessions: 2, scriptName: "scripts/npm-run.mjs", action: "create", skill: null }],
    });
  });

  it("ohne Projekt 400, außerhalb der Projekt-Wurzeln 422", async () => {
    expect((await call("GET", skillSuggestionsPath, human)).status).toBe(400);
    expect((await list(human, "/ausserhalb")).status).toBe(422);
    expect((await call("POST", skillSuggestionDismissPath, human, { project: "/ausserhalb", id: "0".repeat(64) })).status).toBe(422);
  });

  it("ein Agent darf weder lesen noch ablehnen: Menschenfläche (settings.manage)", async () => {
    expect((await list(agent)).status).toBe(403);
    expect((await call("POST", skillSuggestionDismissPath, agent, SkillSuggestionDismiss.parse({ project: dir, id: "0".repeat(64) }))).status).toBe(403);
  });

  it("eine abgelehnte Folge fehlt danach; eine Kennung, die keine ist, wird abgewiesen", async () => {
    const { suggestions } = SkillSuggestionsView.parse((await list(human)).body);
    expect(suggestions).toHaveLength(1);
    expect((await call("POST", skillSuggestionDismissPath, human, { project: dir, id: suggestions[0]!.id })).body).toEqual({ dismissed: true });
    expect(SkillSuggestionsView.parse((await list(human)).body).suggestions).toEqual([]);
    expect((await call("POST", skillSuggestionDismissPath, human, { project: dir, id: "kein-hash" })).status).toBe(400);
  });
});
