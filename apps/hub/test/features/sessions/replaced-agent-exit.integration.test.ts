import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fixture } from "./interrupted-session.integration.support.ts";

/**
 * sim/P0081 V4: Ein Adapter ersetzt den Agenten einer ruhenden Session (Denkstufe an einem Agenten von vor dem Update).
 * Schickt der Mensch sofort danach eine Frage, arbeitet schon der neue Agent, wenn der Hub das Ende des alten bewertet.
 */
afterEach(async () => { for (const dispose of cleanup.splice(0).reverse()) await dispose(); });

const settled = () => new Promise((resolve) => setTimeout(resolve, 400));

describe("Ende eines ersetzten Agenten", () => {
  it("ist kein Abbruch: der Zug des neuen Agenten läuft weiter, egal welches Ereignis zuerst kommt", async () => {
    for (const exitFirst of [true, false]) {
      const f = await fixture({ persistent: true });
      const oldAgentExits = f.exitCallback();
      if (exitFirst) oldAgentExits(0);
      await f.context().spawnWorker(["test-worker"], { persistent: true });
      if (!exitFirst) oldAgentExits(0);
      await settled();
      expect(f.manager.get(f.record.id)?.status, `Ende zuerst: ${exitFirst}`).toBe("working");
      expect((await f.events()).filter((e) => e.payload.kind === "session.interrupted")).toEqual([]);
    }
  });

  it("das Ende des neuen Agenten bleibt ein Abbruch", async () => {
    const f = await fixture({ persistent: true });
    const oldAgentExits = f.exitCallback();
    await f.context().spawnWorker(["test-worker"], { persistent: true });
    oldAgentExits(0);
    await f.interrupt();
    expect(f.manager.get(f.record.id)?.status).toBe("interrupted");
  });
});
