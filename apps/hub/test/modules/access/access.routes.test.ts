import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { accessPath, AccessState } from "@ancientvoid/contracts";
import { AccessFile, AdapterRegistry, EventStore, HubDatabase, SessionManager, TokenService } from "@ancientvoid/core";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/app.ts";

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
  const sessions = new SessionManager(db, store, registry, new ProcessRunner());
  const tokens = new TokenService(db);
  const base = { sessions, tokens, registry, store, auth: { tokens, enforceTailnetIdentity: false } };
  const app = await createHubApp({ ...base, access });
  const bare = await createHubApp(base);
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
    await rm(dir, { recursive: true, force: true });
  }
});
