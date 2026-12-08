import { describe, expect, it } from "vitest";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeRecordingContext } from "@ancientvoid/adapter-testkit";
import type { LoopConnector, LoopDarkGate, SessionSpec } from "@ancientvoid/contracts";
import { internalLoopStarter } from "../../../src/features/loops/application/internal-starter.ts";
import { loopAsAdapter } from "../../../src/features/loops/infrastructure/loop-adapter.ts";

/** EPIC-P91 T91.4 (ADR-0129): jede Session bekommt ihre eigenen Bremsen; intern startet nichts in `dark`. */
describe("Dark-Anbindung der Loops", () => {
  it("der Adapter reicht je Session das Tor des Hubs an den Connector", async () => {
    const seen: Array<{ session: string; gate: LoopDarkGate | undefined }> = [];
    const connector = {
      id: "fake",
      version: "1",
      capabilities: () => ({ agents: "hub", intake: [], modes: [], riskyModes: [], orchestrators: [], controls: [], gates: [], asks: "none", options: [] }),
      start: async (_spec: unknown, ctx: { sessionId: string }, io: { dark?: LoopDarkGate }) => (seen.push({ session: ctx.sessionId, gate: io.dark }), { sessionId: ctx.sessionId }),
    } as unknown as LoopConnector;
    const stateDir = await mkdtemp(join(tmpdir(), "av-loop-dark-"));
    const gates = new Map<string, LoopDarkGate>();
    const adapter = loopAsAdapter(connector, { stateDir, dark: (id) => { const gate = { id } as unknown as LoopDarkGate; gates.set(id, gate); return gate; } });
    const spec = { adapter: "loop:fake", project: "/srv/repo", args: { loop: { mode: "dark" } } } as unknown as SessionSpec;
    for (const sessionId of ["s1", "s2"]) await adapter.start(spec, makeRecordingContext({ sessionId }));
    await adapter.recover!("s1", 0, makeRecordingContext({ sessionId: "s1" }));
    expect(seen.map((s) => s.session)).toEqual(["s1", "s2", "s1"]);
    expect(seen[1]!.gate).toBe(gates.get("s2"));
    expect(seen[2]!.gate).toBe(gates.get("s1"));
  });

  it("der interne Starter lehnt dark ab und startet sonst als loop-review", async () => {
    const created: Array<{ spec: SessionSpec; actor: string }> = [];
    const start = internalLoopStarter("ralph-hub", async (spec, actor) => (created.push({ spec, actor }), { id: "r1" }));
    expect(await start({ project: "/srv/repo", mode: "dark", options: {} })).toEqual({ error: expect.stringContaining("keine Dark-Läufe") });
    expect(created).toEqual([]);
    expect(await start({ project: "/srv/repo", goal: "g", options: { role: "review" } })).toEqual({ sessionId: "r1" });
    expect(created[0]).toMatchObject({ actor: "loop-review", spec: { adapter: "loop:ralph-hub", prompt: "g" } });
    const failing = internalLoopStarter("ralph-hub", async () => { throw new Error("voll"); });
    expect(await failing({ project: "/srv/repo", options: {} })).toEqual({ error: "voll" });
  });
});
