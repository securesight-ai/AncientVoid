import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ProcessRunner } from "@ancientvoid/workers";
import type { FastifyInstance } from "fastify";
import { createHubApp } from "../../../src/composition/app.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";

export interface TerminalHarness {
  dir: string;
  app: FastifyInstance;
  sessions: SessionManager;
  token: string;
  stop(): Promise<void>;
}

/** Hub mit zwei Terminal-Zielen („hub“ lokal, „evo“ per ssh) und einem frischen Geräte-Token. */
export async function startTerminalApp(): Promise<TerminalHarness> {
  const dir = await mkdtemp(join(tmpdir(), "ancientvoid-term-"));
  const db = new HubDatabase(":memory:");
  const registry = new AdapterRegistry();
  const tokens = new TokenService(db);
  const sessions = createSessionManager({ db, events: new EventStore(join(dir, "data")), adapters: registry, workers: new ProcessRunner() });
  const app = await createHubApp(hubAppDeps({
    session: sessions,
    db,
    tokens,
    registry,
    auth: { tokens, enforceTailnetIdentity: false },
    terminals: [
      { id: "hub", label: "Hub-Host", local: true },
      { id: "evo", label: "evox2", ssh: "evo" },
    ],
  }));
  const token = tokens.issue("pixel").token;
  return {
    dir,
    app,
    sessions,
    token,
    async stop() {
      await sessions.shutdown();
      await app.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    },
  };
}

/** Wartet, bis die Bedingung steht — ohne feste Pausen. */
export async function until(check: () => boolean, label = "Bedingung", ms = 10_000): Promise<void> {
  const stop = Date.now() + ms;
  while (!check()) {
    if (Date.now() > stop) throw new Error(`timeout: ${label}`);
    await new Promise((r) => setTimeout(r, 25));
  }
}
