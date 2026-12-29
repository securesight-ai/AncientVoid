import { randomUUID } from "node:crypto";
import { AccessProposals } from "../../../src/features/access/application/access-proposals.ts";
import { createSqliteAccessStore, createSqliteProposalStore } from "../../../src/features/access/infrastructure/sqlite-access-store.ts";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { accessInventoryPath, accessPath, accessProposalRejectPath, accessProposalsPath, accessScanPath, AccessInventory, AccessProposalCreateResult, AccessState, basicFeatures, type Adapter } from "@ancientvoid/contracts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { AccessFile } from "../../../src/features/access/infrastructure/access-file.ts";
import { AccessWatch } from "../../../src/features/access/application/access-watch.ts";
import { scanAccess } from "../../../src/features/access/infrastructure/inventory-scan.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


it("nennt Pfad und Namen, nie Werte, und nur mit Token (EPIC-P97 AC-P97-1)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "p97-route-"));
  const path = join(dir, "secrets.env");
  const value = "Hagebutte-4402-Moor";
  await writeFile(path, `API_KEY=${value}\n`, { mode: 0o600 });
  const access = new AccessFile({ path });
  access.start();
  const db = new HubDatabase(join(dir, "hub.db"));
  const store = new EventStore(dir);
  const registry = new AdapterRegistry();
  const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
  const tokens = new TokenService(db);
  const base = { db,  session: sessions, tokens, registry, store, auth: { tokens, enforceTailnetIdentity: false } };
  const app = await createHubApp(hubAppDeps({ ...base, access }));
  const bare = await createHubApp(hubAppDeps(base));
  try {
    const headers = { authorization: `Bearer ${tokens.issue("p97").token}` };
    expect((await app.inject({ method: "GET", url: accessPath })).statusCode).toBe(401);
    const response = await app.inject({ method: "GET", url: accessPath, headers });
    expect(response.statusCode).toBe(200);
    expect(AccessState.parse(response.json())).toMatchObject({ path, names: ["API_KEY"], problems: [], agentsCanRead: true });
    expect(response.body).not.toContain(value);
    expect((await bare.inject({ method: "GET", url: accessPath, headers })).statusCode).toBe(501);
  } finally {
    await app.close();
    await bare.close();
    access.stop();
    await sessions.shutdown();
    db.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

it("führt die Überwachung auf Zuruf aus und meldet ohne Session (EPIC-P97 AC-P97-4)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "p97-inventory-"));
  const value = "Mispel-1187-Heide";
  await mkdir(join(dir, "projects/app"), { recursive: true });
  const db = new HubDatabase(join(dir, "hub.db"));
  const store = new EventStore(dir);
  const registry = new AdapterRegistry();
  const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
  const tokens = new TokenService(db);
  const accessWatch = new AccessWatch({ store: createSqliteAccessStore(db), scan: () => scanAccess({ home: join(dir, "home"), roots: [join(dir, "projects")] }), notify: (draft) => void sessions.pushHubNotification(draft) });
  const base = { db,  session: sessions, tokens, registry, store, auth: { tokens, enforceTailnetIdentity: false } };
  const app = await createHubApp(hubAppDeps({ ...base, accessWatch }));
  const bare = await createHubApp(hubAppDeps(base));
  try {
    const headers = { authorization: `Bearer ${tokens.issue("p97").token}` };
    expect((await app.inject({ method: "GET", url: accessInventoryPath })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: accessScanPath })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: accessScanPath, headers })).statusCode).toBe(200);
    await writeFile(join(dir, "projects/app/.env"), `API_KEY=${value}\n`, { mode: 0o600 });
    const scanned = await app.inject({ method: "POST", url: accessScanPath, headers });
    expect(AccessInventory.parse(scanned.json()).findings).toMatchObject([{ kind: "env_file", names: ["API_KEY"] }]);
    const feed = await app.inject({ method: "GET", url: "/api/notifications", headers });
    expect(feed.json()).toMatchObject({ items: [{ kind: "access.found", sessionId: "" }, { kind: "access.baseline", sessionId: "" }] });
    expect(feed.body + scanned.body).not.toContain(value);
    expect((await bare.inject({ method: "GET", url: accessInventoryPath, headers })).statusCode).toBe(501);
  } finally {
    await app.close();
    await bare.close();
    await sessions.shutdown();
    db.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

it("führt Vorschläge für einen Zugang: lesen, von einem Agenten annehmen, ablehnen — nur mit Token, nie mit einem Wert (EPIC-P124 T124.4)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "p124-routes-"));
  const access = new AccessFile({ path: join(dir, "secrets.env") });
  access.start();
  const db = new HubDatabase(join(dir, "hub.db"));
  const store = new EventStore(dir);
  const adapter: Adapter = {
    id: "rec",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures() }),
    start: async (_spec, ctx) => ({ sessionId: ctx.sessionId }),
    steer: async () => ({ ok: true }),
    status: async () => ({ state: "healthy" }),
    stop: async () => {},
  };
  const registry = new AdapterRegistry();
  registry.register("rec", () => adapter);
  let entryReady = true;
  const proposals = new AccessProposals({ store: createSqliteProposalStore(db), entryReady: () => entryReady, id: randomUUID, probe: async () => ({ ok: null, detail: 'no "check" path in the rule' }) });
  const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner(), access: { file: access, proposals } });
  const tokens = new TokenService(db);
  const base = { db, session: sessions, tokens, registry, store, auth: { tokens, enforceTailnetIdentity: false } };
  const app = await createHubApp(hubAppDeps({ ...base, access, accessProposals: proposals }));
  const bare = await createHubApp(hubAppDeps({ ...base, access }));
  try {
    const headers = { authorization: `Bearer ${tokens.issue("p124").token}` };
    const record = await sessions.create({ adapter: "rec", project: dir, workspaceMode: "direct", prompt: "Issues lesen" });
    const github = { name: "github-api", target: "https://api.github.com", paths: ["/repos"], reason: "Issues lesen" };
    const gitlab = { name: "gitlab-api", target: "https://gitlab.com", paths: ["/api/v4"], reason: "Merge Requests lesen" };
    const post = (payload: object) => ({ method: "POST" as const, url: accessProposalsPath, headers, payload });

    expect((await app.inject({ method: "GET", url: accessProposalsPath })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: accessProposalsPath, payload: { sessionId: record.id, proposal: github } })).statusCode).toBe(401);

    const own = { authorization: `Bearer ${tokens.issue("reporter:" + record.id).token}` };
    const submission = { method: "POST" as const, headers: own, url: `/api/sessions/${record.id}/access-proposal`, payload: github };
    expect((await app.inject({ ...submission, headers: { authorization: `Bearer ${tokens.issue("fleet:other").token}` } })).statusCode).toBe(403);
    expect((await app.inject({ ...submission, url: "/api/sessions/fremd/access-proposal" })).statusCode).toBe(403);
    expect((await app.inject({ ...submission, payload: { ...github, sessionId: "fremd" } })).statusCode).toBe(400);
    expect((await app.inject({ method: "GET", headers: own, url: accessProposalsPath })).statusCode).toBe(403);
    const created = await app.inject(post({ sessionId: record.id, proposal: github }));
    expect(created.statusCode).toBe(200);
    const answer = AccessProposalCreateResult.parse(created.json());
    expect(answer).toMatchObject({ ok: true, created: true, record: { state: "open", origin: "agent", secret: "GITHUB_API_TOKEN", check: "/repos", sessions: [record.id] } });
    expect((await app.inject(post({ sessionId: record.id, proposal: github }))).json()).toMatchObject({ ok: true, created: false, record: { repeats: 2, state: "open" } });

    expect((await app.inject(submission)).json()).toEqual({ created: false, state: "open" });

    // Was kein Vorschlag ist, kommt nicht an: ohne Grund, mit einem Wert, mit klarem HTTP, für eine Session, die es nicht gibt.
    const refusedCases: [object, number, string][] = [
      [{ sessionId: record.id, proposal: { ...github, reason: "" } }, 400, "invalid_proposal"],
      [{ sessionId: record.id, proposal: { ...gitlab, value: "Geheim-4711" } }, 400, "invalid_proposal"],
      [{ sessionId: record.id, proposal: { ...gitlab, target: "http://gitlab.com" } }, 400, "invalid_proposal"],
      [{ sessionId: "unbekannt", proposal: gitlab }, 404, "session_not_found"],
    ];
    for (const [payload, status, error] of refusedCases) {
      const refused = await app.inject(post(payload));
      expect(refused.statusCode, JSON.stringify(payload)).toBe(status);
      expect(refused.json().error, JSON.stringify(payload)).toBe(error);
      expect(refused.body).not.toContain("Geheim-4711");
    }
    // Ohne Eingabe-Origin, die antwortet, gibt es keinen Chat-Weg (AC-P124-5).
    entryReady = false;
    const notReady = await app.inject(post({ sessionId: record.id, proposal: gitlab }));
    expect(notReady.statusCode).toBe(400);
    expect(notReady.json()).toMatchObject({ error: "entry_not_ready" });
    entryReady = true;

    // Die Karte steht im Ereignisstrom der Session.
    await expect.poll(async () => (await store.replay(record.id)).some((event) => event.payload.kind === "access.proposal")).toBe(true);
    const list = await app.inject({ method: "GET", url: accessProposalsPath, headers });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject([{ id: answer.record.id, state: "open", repeats: 3, name: "github-api", target: "https://api.github.com" }]);
    expect(list.body).not.toContain("Geheim-4711");

    const reject = { method: "POST" as const, headers, url: accessProposalRejectPath(answer.record.id) };
    const rejected = await app.inject(reject);
    expect(rejected.statusCode).toBe(200);
    expect(rejected.json()).toMatchObject({ id: answer.record.id, state: "rejected", probe: null });
    // Was endete, endet nur einmal; eine unbekannte Kennung gibt es nicht.
    expect((await app.inject(reject)).statusCode).toBe(404);
    expect((await app.inject({ ...reject, url: accessProposalRejectPath("11111111-1111-4111-8111-111111111111") })).statusCode).toBe(404);
    await expect.poll(async () => (await store.replay(record.id)).some((event) => event.payload.kind === "access.proposal.result" && event.payload.state === "rejected")).toBe(true);

    expect((await bare.inject({ method: "GET", url: accessProposalsPath, headers })).statusCode).toBe(501);
    expect((await bare.inject(post({ sessionId: record.id, proposal: gitlab }))).statusCode).toBe(501);
  } finally {
    await app.close();
    await bare.close();
    access.stop();
    await sessions.shutdown();
    db.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
