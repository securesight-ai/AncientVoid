import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { ProcessRunner } from "@ancientvoid/workers";
import { AdapterRegistry } from "../apps/hub/src/composition/adapter-registry.ts";
import { HubDatabase } from "../apps/hub/src/composition/db.ts";
import { createOperationStore } from "../apps/hub/src/features/approvals/index.ts";
import { EventStore } from "../apps/hub/src/features/sessions/infrastructure/eventstore.ts";
import { createBareSessions } from "./bare-sessions.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

/** BUG-0431: Mess- und Demo-Skripte sind meist .mjs und damit außerhalb des Typecheck. Fünf von ihnen setzten den
 * Sessions-Kern selbst zusammen und blieben stehen, sobald er einen Hafen mehr verlangte. */
describe("Sessions-Kern für Skripte (BUG-0431)", () => {
  it("startet mit den Häfen, die ein Skript mitbringt, und führt eine Session", async () => {
    const dir = mkdtempSync(join(tmpdir(), "bare-sessions-"));
    dirs.push(dir);
    const db = new HubDatabase(":memory:");
    const adapters = new AdapterRegistry();
    adapters.register("dummy", createDummy, { eventsPerSecond: 5, autoStopAfterEvents: 0 });
    const sessions = createBareSessions({
      db,
      events: new EventStore(join(dir, "events")),
      adapters,
      workers: new ProcessRunner(),
      operations: createOperationStore(db),
    });
    try {
      const record = await sessions.create({ adapter: "dummy", project: dir });
      expect(sessions.get(record.id)?.status).toBe("working");
      expect((await sessions.stop(record.id)).ok).toBe(true);
    } finally {
      await sessions.shutdown();
      db.close();
    }
  });

  it("kein anderes Skript setzt den Kern von Hand zusammen", () => {
    const eigene = readdirSync(here)
      .filter((name) => /\.(mjs|ts)$/.test(name) && !name.startsWith("bare-sessions"))
      .filter((name) => /\bcreateSessionsService\s*\(/.test(readFileSync(join(here, name), "utf8")));
    expect(eigene, "createBareSessions aus scripts/bare-sessions.ts verwenden").toEqual([]);
  });
});
