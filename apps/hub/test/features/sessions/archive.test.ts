import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { HubDatabase } from "../../../src/composition/db.ts";

describe("setArchived", () => {
  it("keeps the flag across a later read and does not drop the session", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-arch-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 1, autoStopAfterEvents: 1 });
    const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const created = await manager.create({ adapter: "dummy", project: dir });
      expect(created.archived).toBe(false);
      const archived = manager.setArchived(created.id, true);
      expect(archived.archived).toBe(true);
      expect(manager.get(created.id)?.archived).toBe(true);
      expect(manager.list().some((session) => session.id === created.id)).toBe(true);
      expect(manager.setArchived(created.id, false).archived).toBe(false);
    } finally {
      await manager.shutdown().catch(() => undefined);
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
