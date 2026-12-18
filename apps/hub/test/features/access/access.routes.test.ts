import { createSqliteAccessStore } from "../../../src/features/access/infrastructure/sqlite-access-store.ts";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { accessInventoryPath, accessPath, accessScanPath, AccessInventory, AccessState } from "@ancientvoid/contracts";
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
