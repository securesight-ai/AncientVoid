import { describe, expect, it } from "vitest";
import type { ActivityReport, AdapterContext, EmittedEvent } from "@ancientvoid/contracts";
import { makeRecordingContext, waitFor } from "@ancientvoid/adapter-testkit";
import { createAdapter } from "../src/index.ts";
import { fakeStreamingClaude } from "./adapter.support.ts";

/**
 * EPIC-P123 T123.1/T123.6: Was der Claude-Adapter als Arbeit meldet. Am Live-Hub beobachtet am
 * 23.12.2026 (Claude Code 2.1.353, 397 `task_started`-Zeilen): `task_type` ist `local_bash`
 * (Hintergrund-Shell) oder `local_agent` (Subagent). Die Zeilen hier sind synthetisch in dieser aufgezeichneten Form.
 */
const line = (value: Record<string, unknown>) => `${JSON.stringify(value)}\n`;
const started = (task_id: string, description: string, task_type: string) =>
  line({ type: "system", subtype: "task_started", task_id, description, is_backgrounded: true, task_type, session_id: "s9", uuid: `u-${task_id}` });

describe("claude adapter — Arbeit im Register (EPIC-P123)", () => {
  function harness() {
    const proc = fakeStreamingClaude();
    const reports: ActivityReport[] = [];
    const ctx = makeRecordingContext({ spawnWorker: async () => proc, activity: (report) => { reports.push(report); } } as Partial<AdapterContext>);
    return { proc, reports, ctx };
  }

  it("eine Hintergrund-Shell (task_type local_bash) meldet er als „job“, einen Subagenten (local_agent) als „agent“", async () => {
    const { proc, reports, ctx } = harness();
    const adapter = createAdapter();
    await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go" }, ctx);
    try {
      proc.pushLines([
        started("bzbiulpsb", "cd projekt && npm run test", "local_bash"),
        line({ type: "system", subtype: "task_notification", task_id: "bzbiulpsb", status: "completed", session_id: "s9" }),
        started("a1b2c3d4", "Review lesen", "local_agent"),
        line({ type: "system", subtype: "task_notification", task_id: "a1b2c3d4", status: "failed", session_id: "s9" }),
        started("k5n8p2q4", "Drittes", "local_workflow"),
        line({ type: "system", subtype: "task_notification", task_id: "k5n8p2q4", status: "completed", session_id: "s9" }),
      ].join(""));
      await waitFor(() => reports.length >= 6);
      expect(reports).toEqual([
        { id: "task:bzbiulpsb", kind: "job", state: "running", label: "cd projekt && npm run test" },
        { id: "task:bzbiulpsb", kind: "job", state: "completed" },
        { id: "task:a1b2c3d4", kind: "agent", state: "running", label: "Review lesen" },
        { id: "task:a1b2c3d4", kind: "agent", state: "failed" },
        { id: "task:k5n8p2q4", kind: "agent", state: "running", label: "Drittes" },
        { id: "task:k5n8p2q4", kind: "agent", state: "completed" },
      ]);
    } finally {
      proc.exitWith(0);
    }
  });

  it("ein Werkzeugaufruf im Zug meldet keine Arbeit", async () => {
    const { proc, reports, ctx } = harness();
    const adapter = createAdapter();
    await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go" }, ctx);
    proc.pushLines(line({
      type: "assistant",
      session_id: "s9",
      message: { id: "m9", role: "assistant", content: [{ type: "tool_use", id: "toolu_1", name: "Bash", input: { command: "npm test", run_in_background: true } }] },
    }));
    await waitFor(() => ctx.events.some((event) => event.type === "tool_use"));
    expect(reports).toEqual([]);
    proc.exitWith(0);
  });
});
