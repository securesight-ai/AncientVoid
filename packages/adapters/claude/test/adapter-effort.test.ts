import { describe, it, expect } from "vitest";
import { makeRecordingContext } from "@ancientvoid/adapter-testkit";
import { createAdapter } from "../src/index.ts";
import { fakeStreamingClaude } from "./adapter.support.ts";

/** EPIC-P122 / ADR-0158 — die Effort-Stufe der Session geht als `--effort` an die CLI, sonst nie. */
const effortOf = (cmd: string[] | undefined) => (cmd && cmd.includes("--effort") ? cmd[cmd.indexOf("--effort") + 1] : undefined);

function harness() {
  const spawned: string[][] = [];
  const procs: ReturnType<typeof fakeStreamingClaude>[] = [];
  const ctx = makeRecordingContext({
    spawnWorker: async (cmd) => {
      spawned.push(cmd);
      const proc = fakeStreamingClaude();
      procs.push(proc);
      return proc;
    },
  });
  const last = () => procs[procs.length - 1]!;
  return { spawned, ctx, last };
}

describe("claude adapter — Effort-Stufe (ADR-0158)", () => {
  it("AC-P122-1: der Katalog nennt Versionen mit ihren Stufen", async () => {
    const models = await createAdapter().models!();
    const opus = models.find((m) => m.id === "claude-opus-5-6");
    expect(opus).toMatchObject({ label: "Opus 5.6", efforts: ["low", "medium", "high", "xhigh", "max"], defaultEffort: "medium" });
    expect(models.find((m) => m.id === "claude-sonnet-5-6")?.label).toBe("Sonnet 5.6");
    expect(createAdapter().capabilities().features.effortChoice).toBe(true);
  });

  it("AC-P122-2: ohne Wahl kein --effort, mit Wahl auf dem Start und jedem späteren Zug", async () => {
    const ohne = harness();
    const a = createAdapter();
    await a.start({ adapter: "claude", project: "/tmp", prompt: "go", model: "opus" }, ohne.ctx);
    expect(ohne.spawned[0]).not.toContain("--effort");

    const { spawned, ctx, last } = harness();
    const adapter = createAdapter();
    const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go", model: "claude-opus-5-6", args: { effort: "high" } }, ctx);
    last().exitWith(0);
    await last().exited();
    await adapter.steer(handle, { kind: "prompt", text: "weiter" }, ctx);
    expect(effortOf(spawned[0])).toBe("high");
    expect(effortOf(spawned[1])).toBe("high");
  });

  it("configure setzt die Stufe ab dem nächsten Prozess; null stellt auf den CLI-Standard zurück", async () => {
    const { spawned, ctx, last } = harness();
    const adapter = createAdapter();
    const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go", model: "opus" }, ctx);
    // Der Prozess lebt noch: die Stufe lässt sich nicht live ändern — der Ack sagt es.
    const live = await adapter.steer(handle, { kind: "configure", effort: "max" }, ctx);
    expect(live.ok).toBe(true);
    expect(live.detail).toMatch(/nächsten Prozess-Start/);
    last().exitWith(0);
    await last().exited();
    await adapter.steer(handle, { kind: "prompt", text: "zwei" }, ctx);
    expect(effortOf(spawned[1])).toBe("max");
    last().exitWith(0);
    await last().exited();
    expect((await adapter.steer(handle, { kind: "configure", effort: null }, ctx)).ok).toBe(true);
    await adapter.steer(handle, { kind: "prompt", text: "drei" }, ctx);
    expect(spawned[2]).not.toContain("--effort");
  });
});
