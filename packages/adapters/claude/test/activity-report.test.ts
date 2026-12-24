import { describe, expect, it } from "vitest";
import type { ActivityReport, AdapterContext } from "@ancientvoid/contracts";
import { makeRecordingContext, waitFor } from "@ancientvoid/adapter-testkit";
import { createAdapter } from "../src/index.ts";
import { fakeStreamingClaude } from "./adapter.support.ts";

/**
 * EPIC-P123 T123.1: Was der Claude-Adapter als Arbeit meldet — vor T123.6 am heutigen Verhalten
 * festgehalten. Am Live-Hub beobachtet am 23.12.2026 (Claude Code 2.1.353): eine Hintergrund-Shell
 * steht als `task:<Kennung>` mit ihrer Befehlszeile als Name im Register, geführt als Subagent.
 * Die Zeilen hier sind synthetisch; die Art einer Aufgabe (`task_type`) steht laut CLI-Bau am Strom,
 * der Adapter wertet sie nicht aus.
 */
const line = (value: Record<string, unknown>) => `${JSON.stringify(value)}\n`;

describe("claude adapter — Arbeit im Register (EPIC-P123 T123.1)", () => {
  function harness() {
    const proc = fakeStreamingClaude();
    const reports: ActivityReport[] = [];
    const ctx = makeRecordingContext({ spawnWorker: async () => proc, activity: (report) => { reports.push(report); } } as Partial<AdapterContext>);
    return { proc, reports, ctx };
  }

  it("task_started und task_notification melden jede Aufgabe als „agent“, eine Hintergrund-Shell wie einen Subagenten", async () => {
    const { proc, reports, ctx } = harness();
    const adapter = createAdapter();
    await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go" }, ctx);
    try {
      proc.pushLines([
        line({ type: "system", subtype: "task_started", task_id: "bzbiulpsb", description: "cd projekt && npm run test", task_type: "local_bash", session_id: "s9" }),
        line({ type: "system", subtype: "task_notification", task_id: "bzbiulpsb", status: "completed", session_id: "s9" }),
        line({ type: "system", subtype: "task_started", task_id: "a1b2c3d4", description: "Review lesen", task_type: "local_agent", session_id: "s9" }),
        line({ type: "system", subtype: "task_notification", task_id: "a1b2c3d4", status: "failed", session_id: "s9" }),
      ].join(""));
      await waitFor(() => reports.length >= 4);
      expect(reports).toEqual([
        { id: "task:bzbiulpsb", kind: "agent", state: "running", label: "cd projekt && npm run test" },
        { id: "task:bzbiulpsb", kind: "agent", state: "completed" },
        { id: "task:a1b2c3d4", kind: "agent", state: "running", label: "Review lesen" },
        { id: "task:a1b2c3d4", kind: "agent", state: "failed" },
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

  it("eine Aufgabe, die nur als „task_updated“ endet, bleibt offen: der Adapter liest nur Start und Benachrichtigung", async () => {
    const { proc, reports, ctx } = harness();
    const adapter = createAdapter();
    await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go" }, ctx);
    proc.pushLines([
      line({ type: "system", subtype: "task_started", task_id: "b5c6d7e8", description: "Wächter", session_id: "s9" }),
      line({ type: "system", subtype: "task_updated", task_id: "b5c6d7e8", status: "killed", session_id: "s9" }),
      line({ type: "system", subtype: "background_tasks_changed", tasks: [], session_id: "s9" }),
    ].join(""));
    await waitFor(() => reports.length >= 1);
    // Nur der Start kam an: das Ende als „task_updated“ und die geleerte Aufgabenliste sprechen den Adapter nicht.
    await waitFor(() => ctx.events.filter((event) => event.type === "system").length >= 5);
    expect(reports).toEqual([{ id: "task:b5c6d7e8", kind: "agent", state: "running", label: "Wächter" }]);
    proc.exitWith(0);
  });
});
