import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { createAdapter } from "@ancientvoid/adapter-dummy";
import { ALLOW_SECRETS_HEADER } from "@ancientvoid/contracts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { AccessFile } from "../../../src/features/access/infrastructure/access-file.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


it("hält Start, Nachricht und Warteschlange an, bevor etwas gespeichert wird (EPIC-P97 AC-P97-3)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "p97-hold-"));
  const path = join(dir, "secrets.env");
  const access = new AccessFile({ path });
  access.start();
  const db = new HubDatabase(join(dir, "hub.db"));
  const store = new EventStore(dir);
  const registry = new AdapterRegistry();
  registry.register("dummy", createAdapter);
  const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner(), access: { file: access } });
  const tokens = new TokenService(db);
  const app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, store, access, projectRoots: [dir], auth: { tokens, enforceTailnetIdentity: false } }));
  const value = `Berberitze-${Date.now()}`;
  const text = `Sudo pw ist ${value}`;
  const filesWithValue = async (): Promise<string[]> => {
    await store.flush();
    const hits: string[] = [];
    for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
      if (entry.isFile() && (await readFile(join(entry.parentPath, entry.name))).includes(value)) hits.push(entry.name);
    }
    return hits;
  };
  try {
    const headers = { authorization: `Bearer ${tokens.issue("p97").token}` };
    const post = (url: string, payload: object, extra: Record<string, string> = {}) => app.inject({ method: "POST", url, headers: { ...headers, ...extra }, payload });
    const start = { adapter: "dummy", project: dir, workspaceMode: "direct" };

    const held = await post("/api/sessions", { ...start, prompt: text });
    expect(held.statusCode, held.body).toBe(428);
    expect(held.json()).toMatchObject({ code: "secret_held", path, names: ["SUDO_PASSWORD"] });
    expect(held.body).not.toContain(value);
    expect(sessions.list()).toEqual([]);

    const created = await post("/api/sessions", { ...start, prompt: "Hallo" });
    expect(created.statusCode, created.body).toBe(201);
    const { id } = created.json() as { id: string };
    for (const queue of [false, true]) {
      const steer = await post(`/api/sessions/${id}/steer`, { kind: "prompt", text, ...(queue ? { queue } : {}) });
      expect(steer.statusCode, steer.body).toBe(428);
    }
    expect(sessions.queued(id)).toEqual([]);
    await expect(sessions.steer(id, { kind: "prompt", text })).rejects.toMatchObject({ code: "secret_held", names: ["SUDO_PASSWORD"] });
    const handover = await post(`/api/sessions/${id}/handover`, { adapter: "dummy", prompt: text });
    expect(handover.statusCode, handover.body).toBe(428);
    expect(await filesWithValue()).toEqual([]);

    // „Trotzdem senden“: bewusst zugestellt, die Ablagen bleiben geschwärzt.
    const released = await post(`/api/sessions/${id}/steer`, { kind: "prompt", text, queue: true }, { [ALLOW_SECRETS_HEADER]: "1" });
    expect(released.statusCode, released.body).toBe(200);
  } finally {
    await app.close();
    access.stop();
    await sessions.shutdown();
    db.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}, 20_000);
