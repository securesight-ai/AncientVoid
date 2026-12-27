import { describe, expect, it } from "vitest";
import { makeRecordingContext } from "@ancientvoid/adapter-testkit";
import { createAdapter } from "../src/index.ts";
import { fakeStreamingClaude } from "./adapter.support.ts";

/**
 * `recover()` nach einem Hub-Neustart (ADR-0014). Das Modell der Session prüft der Block
 * „BUG-0414“ in adapter-lifecycle.test.ts; hier steht der Modus.
 */
describe("claude adapter — recover() und der Modus der Session (BUG-0484, ADR-0033)", () => {
  const NATIVE = "d154ee1b-0000-4000-8000-000000000002";
  const modeOf = (cmd: string[]) => cmd[cmd.indexOf("--permission-mode") + 1];

  /** Hub-Neustart ohne übernommenen Prozess: der nächste Prompt spawnt `--resume` neu. */
  const nextSpawn = async (context: Record<string, unknown>, config?: Readonly<Record<string, unknown>>) => {
    const spawned: string[][] = [];
    const ctx = makeRecordingContext({
      adoptWorker: async () => null,
      nativeSessionId: NATIVE,
      ...context,
      spawnWorker: async (cmd) => {
        spawned.push(cmd);
        return fakeStreamingClaude();
      },
    });
    const adapter = createAdapter(config);
    const handle = await adapter.recover!("s1", 0, ctx);
    expect((await adapter.steer(handle!, { kind: "prompt", text: "weiter" }, ctx)).ok).toBe(true);
    expect(spawned).toHaveLength(1);
    expect(spawned[0]).toEqual(expect.arrayContaining(["--resume", NATIVE]));
    return spawned[0]!;
  };

  it("recover trägt den gespeicherten Modus in den ersten Neustart — nach „Auto“ wie nach „Plan“", async () => {
    for (const permissionMode of ["auto", "plan"]) {
      expect(modeOf(await nextSpawn({ permissionMode })), permissionMode).toBe(permissionMode);
    }
  });

  it("ohne Modus der Session gilt der Modus der Registrierung, sonst keiner — wie beim Start", async () => {
    expect(await nextSpawn({ permissionMode: null })).not.toContain("--permission-mode");
    expect(modeOf(await nextSpawn({ permissionMode: null }, { permissionMode: "plan" }))).toBe("plan");
    expect(modeOf(await nextSpawn({}, { permissionMode: "plan" }))).toBe("plan");
  });

  it("ein übernommener Prozess, der später endet, startet ebenfalls mit dem Modus neu", async () => {
    const adopted = fakeStreamingClaude();
    const spawned: string[][] = [];
    const ctx = makeRecordingContext({
      adoptWorker: async () => adopted,
      nativeSessionId: NATIVE,
      permissionMode: "auto",
      spawnWorker: async (cmd) => {
        spawned.push(cmd);
        return fakeStreamingClaude();
      },
    });
    const adapter = createAdapter();
    const handle = await adapter.recover!("s1", 0, ctx);
    expect(handle).toEqual({ sessionId: "s1", pid: 4242 });
    await adapter.steer(handle!, { kind: "prompt", text: "im laufenden Prozess" }, ctx);
    expect(spawned).toHaveLength(0);
    adopted.exitWith(0);
    await adopted.exited();
    await adapter.steer(handle!, { kind: "prompt", text: "nach dem Prozessende" }, ctx);
    expect(spawned).toHaveLength(1);
    expect(modeOf(spawned[0]!)).toBe("auto");
  });
});
