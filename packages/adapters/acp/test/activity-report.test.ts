import { describe, expect, it } from "vitest";
import { chmodSync } from "node:fs";
import type { ActivityReport, AdapterContext } from "@ancientvoid/contracts";
import { makeRecordingContext, waitFor } from "@ancientvoid/adapter-testkit";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter } from "../src/index.ts";
import { agent, texts } from "./adapter.support.ts";

chmodSync(agent, 0o755);

/**
 * EPIC-P123 T123.1: Was der ACP-Adapter (omp, opencode) als Arbeit meldet — vor T123.6 am heutigen
 * Verhalten festgehalten. Meldungen entstehen nur aus `tool_call` und `tool_call_update`; was der
 * Harness neben dem Zug treibt, spricht der Strom nicht an.
 */
function harness() {
  const turns: string[] = [];
  const reports: ActivityReport[] = [];
  const runner = new ProcessRunner();
  const ctx = makeRecordingContext({
    workdir: process.cwd(),
    spawnWorker: (cmd, o) => runner.spawn({ name: "acp-test", cwd: process.cwd(), cmd, ...(o?.env ? { env: o.env } : {}) }),
    requestToolPermission: async (req) => ({ behavior: "allow", updatedInput: req.input }),
    turn: (state: "working" | "idle") => turns.push(state),
    activity: (report) => { reports.push(report); },
  } as Partial<AdapterContext>);
  return { ctx, turns, reports };
}

describe("acp adapter — Arbeit im Register (EPIC-P123 T123.1)", () => {
  it("ein Werkzeugaufruf läuft als „tool“ von der Anmeldung bis zum letzten Update", async () => {
    const { ctx, turns, reports } = harness();
    const adapter = createAdapter({ command: [agent], label: "fake" });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "WERKZEUG" }, ctx);
    try {
      await waitFor(() => turns.includes("idle") && reports.length >= 2);
      expect(reports).toHaveLength(2);
      expect(reports[0]).toMatchObject({ kind: "tool", state: "running", label: "echo hallo-acp" });
      expect(reports[0]?.id).toMatch(/^tool:call_[0-9a-f]{8}$/);
      expect(reports[1]).toMatchObject({ id: reports[0]?.id, kind: "tool", state: "completed" });
    } finally {
      await adapter.stop(handle, ctx);
    }
  });

  it("ein Hintergrund-Ergebnis nach dem Zug kommt als Text, nicht als Arbeit: das Register bleibt leer", async () => {
    const { ctx, turns, reports } = harness();
    const adapter = createAdapter({ command: [agent], label: "fake" });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "HINTERGRUND" }, ctx);
    try {
      await waitFor(() => turns.includes("idle"));
      await waitFor(() => texts(ctx.events, "assistant").some((text) => text?.includes("Zug abgeschlossen.")));
      expect(reports).toEqual([]);
    } finally {
      await adapter.stop(handle, ctx);
    }
  });
});
