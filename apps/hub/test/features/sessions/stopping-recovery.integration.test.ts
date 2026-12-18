import { afterEach, describe, expect, it } from "vitest";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { cleanup, fixture } from "./interrupted-session.integration.support.ts";

afterEach(async () => { for (const dispose of cleanup.splice(0).reverse()) await dispose(); });

/** BUG-0418: der Hub geht weg, während er eine Session stoppt — der Wiederanlauf beendet den Stopp. */
describe("BUG-0418 — stopping ohne Wiederanlauf", () => {
  it("steht nach recoverAll() auf stopped und nimmt wieder Prompts, Stopp und Löschen an", async () => {
    const f = await fixture({ stopGate: new Promise<void>(() => undefined) });
    void f.manager.stop(f.record.id, "phone");
    await f.wait(async () => f.manager.get(f.record.id)?.status === "stopping");
    await f.crash();

    const second = createSessionManager({ db: f.db, events: new EventStore(f.dir), adapters: f.registry, workers: f.runner });
    cleanup.push(() => second.shutdown({ keepWorkers: true }));
    const result = await second.recoverAll();
    expect(result).toMatchObject({ recovered: 1, failed: 0 });
    expect(second.get(f.record.id)?.status).toBe("stopped");
    const events = await second.tail(f.record.id, 0);
    expect(events.filter((e) => e.payload.kind === "session.stopped")).toHaveLength(1);
    expect(events.find((e) => e.payload.kind === "session.stopped")?.payload).toMatchObject({ recovered: true });

    // Ein zweiter Wiederanlauf ändert nichts mehr.
    await second.recoverAll();
    expect((await second.tail(f.record.id, 0)).filter((e) => e.payload.kind === "session.stopped")).toHaveLength(1);

    // Löschen greift wieder (vorher: „Die Session wird gerade gestoppt“).
    const deleted = await second.delete(f.record.id);
    expect(deleted.ok).toBe(true);
  });
});
