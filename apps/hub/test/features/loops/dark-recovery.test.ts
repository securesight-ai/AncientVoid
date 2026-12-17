import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AdapterContext, LoopConnector, LoopIo, LoopStartSpec } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { loopAsAdapter } from "../../../src/features/loops/infrastructure/loop-adapter.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";

/** EPIC-P91 T91.4/T91.13 (ADR-0129/0133, K7): ein Loop wartet zwischen den Zügen, ohne fertig zu sein. */
describe("Recovery wartender Loop-Läufe", () => {
  it.each([
    ["Absturz (nichts wird gestoppt)", { keepWorkers: true }],
    ["geordneter Neustart ohne tmux", {}],
  ])("nimmt im Status idle genau die Läufe wieder auf, die der Connector als offen meldet: %s", async (_name, shutdown) => {
    const dir = await mkdtemp(join(tmpdir(), "av-dark-recover-"));
    const started: string[] = [];
    const stopped: string[] = [];
    const cursorFor = (goal: string) => (goal === "offen" ? { open: true } : { open: false });
    const connector = {
      id: "fake",
      version: "1",
      capabilities: () => ({ agents: "hub", intake: [], modes: ["goal-gate", "dark"], riskyModes: ["dark"], orchestrators: [], controls: [], gates: [], asks: "none", options: [] }),
      // Ein Zug: Worker endet mit 0, danach ist die Session `idle`.
      start: async (spec: LoopStartSpec, ctx: AdapterContext, io: LoopIo) => {
        started.push(spec.goal!);
        io.saveCursor(cursorFor(spec.goal!));
        await ctx.spawnWorker(["true"], { name: "turn" });
        return { sessionId: ctx.sessionId };
      },
      stop: async (handle: { sessionId: string }) => void stopped.push(handle.sessionId),
      resumesAfterRestart: (spec: LoopStartSpec, cursor: unknown) => spec.mode === "dark" || (cursor as { open?: boolean } | null)?.open === true,
    } as unknown as LoopConnector;
    const registry = new AdapterRegistry();
    registry.register("loop:fake", () => loopAsAdapter(connector, { stateDir: join(dir, "loops") }));
    const manager = () => createSessionManager({
                                               db: new HubDatabase(join(dir, "hub.db")),
                                               events: new EventStore(dir),
                                               adapters: registry,
                                               workers: new ProcessRunner(),
                                             });
    const first = manager();
    let second: SessionManager | undefined;
    try {
      const runs = { dark: { mode: "dark", options: {} }, offen: { options: {} }, fertig: { options: {} } };
      const ids: string[] = [];
      for (const [goal, loop] of Object.entries(runs)) {
        ids.push((await first.create({ adapter: "loop:fake", project: dir, prompt: goal, args: { loop } })).id);
      }
      await expect.poll(() => ids.map((id) => first.get(id)?.status), { timeout: 5_000 }).toEqual(["idle", "idle", "idle"]);
      await first.shutdown(shutdown);
      // Ein offener Lauf wird nie gestoppt: stop() verwürfe seine Startvorgabe.
      expect(stopped).not.toContain(ids[0]);
      expect(stopped).not.toContain(ids[1]);
      started.length = 0;

      second = manager();
      expect(await second.recoverAll()).toMatchObject({ recovered: 3, failed: 0 });
      expect(started.sort()).toEqual(["dark", "offen"]);
    } finally {
      await second?.shutdown();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
