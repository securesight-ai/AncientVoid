import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AdapterContext, LoopConnector, LoopStartSpec } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { AdapterRegistry } from "../../../src/modules/harness/registry.ts";
import { loopAsAdapter } from "../../../src/modules/loops/index.ts";
import { SessionManager } from "../../../src/modules/sessions/session-manager.ts";
import { HubDatabase } from "../../../src/platform/db.ts";
import { EventStore } from "../../../src/platform/eventstore.ts";

/** EPIC-P91 T91.4 (ADR-0129, K7): ein Dark-Lauf wartet zwischen den Zügen auf Review und CI. */
describe("Recovery wartender Dark-Läufe", () => {
  it("nimmt Dark-Lauf und Dark-Review auch im Status idle wieder auf; goal-gate bleibt wie bisher", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-dark-recover-"));
    const started: string[] = [];
    const connector = {
      id: "fake",
      version: "1",
      capabilities: () => ({ agents: "hub", intake: [], modes: ["goal-gate", "dark"], riskyModes: ["dark"], orchestrators: [], controls: [], gates: [], asks: "none", options: [] }),
      // Ein Zug: Worker endet mit 0, danach ist die Session `idle`.
      start: async (spec: LoopStartSpec, ctx: AdapterContext) => {
        started.push(spec.goal!);
        await ctx.spawnWorker(["true"], { name: "turn" });
        return { sessionId: ctx.sessionId };
      },
      stop: async () => undefined,
    } as unknown as LoopConnector;
    const registry = new AdapterRegistry();
    registry.register("loop:fake", () => loopAsAdapter(connector, { stateDir: join(dir, "loops") }));
    const manager = () => new SessionManager(new HubDatabase(join(dir, "hub.db")), new EventStore(dir), registry, new ProcessRunner());
    const first = manager();
    let second: SessionManager | undefined;
    try {
      const runs = { dark: { mode: "dark", options: {} }, review: { options: { darkRun: "r1" } }, gate: { options: {} } };
      const ids: string[] = [];
      for (const [goal, loop] of Object.entries(runs)) {
        ids.push((await first.create({ adapter: "loop:fake", project: dir, prompt: goal, args: { loop } })).id);
      }
      await expect.poll(() => ids.map((id) => first.get(id)?.status), { timeout: 5_000 }).toEqual(["idle", "idle", "idle"]);
      await first.shutdown({ keepWorkers: true }); // Hub weg, nichts wird gestoppt (wie nach einem Absturz)
      started.length = 0;

      second = manager();
      expect(await second.recoverAll()).toMatchObject({ recovered: 3, failed: 0 });
      expect(started.sort()).toEqual(["dark", "review"]);
    } finally {
      await second?.shutdown();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
