import { describe, expect, it } from "vitest";
import type { ActivityReport, AdapterContext, EmittedEvent } from "@ancientvoid/contracts";
import { makeRecordingContext, waitFor } from "@ancientvoid/adapter-testkit";
import { createAdapter } from "../src/index.ts";
import { fakeStreamingClaude } from "./adapter.support.ts";

/**
 * EPIC-P123 T123.1/T123.6: Was der Claude-Adapter als Arbeit meldet. Am Live-Hub beobachtet am
 * 23.12.2026 (Claude Code 2.1.353, 397 `task_started`-Zeilen): `task_type` ist `local_bash`
 * (Hintergrund-Shell) oder `local_agent` (Subagent); ein Ende über `task_updated` trägt den
 * Status in `patch.status`. Die Zeilen hier sind synthetisch in dieser aufgezeichneten Form.
 */
const line = (value: Record<string, unknown>) => `${JSON.stringify(value)}\n`;
const started = (task_id: string, description: string, task_type: string) =>
  line({ type: "system", subtype: "task_started", task_id, description, is_backgrounded: true, task_type, session_id: "s9", uuid: `u-${task_id}` });
const updated = (task_id: string, status: string) =>
  line({ type: "system", subtype: "task_updated", task_id, patch: { status, end_time: 1 }, session_id: "s9", uuid: `e-${task_id}-${status}` });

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

  it("eine Aufgabe, die nur über „task_updated“ endet, wird geschlossen: completed als Erfolg, jeder andere Status als Fehler", async () => {
    const { proc, reports, ctx } = harness();
    const adapter = createAdapter();
    await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go" }, ctx);
    proc.pushLines([
      started("b5c6d7e8", "Wächter", "local_bash"),
      line({ type: "system", subtype: "task_updated", task_id: "b5c6d7e8", patch: { is_backgrounded: true }, session_id: "s9" }),
      updated("b5c6d7e8", "completed"),
      started("c6d7e8f9", "Messreihe", "local_agent"),
      updated("c6d7e8f9", "killed"),
    ].join(""));
    await waitFor(() => reports.length >= 4);
    expect(reports).toEqual([
      { id: "task:b5c6d7e8", kind: "job", state: "running", label: "Wächter" },
      { id: "task:b5c6d7e8", kind: "job", state: "completed" },
      { id: "task:c6d7e8f9", kind: "agent", state: "running", label: "Messreihe" },
      { id: "task:c6d7e8f9", kind: "agent", state: "failed" },
    ]);
    proc.exitWith(0);
  });

  it("ein task_updated mit laufendem Stand (pending, running) ist kein Ende: die Aufgabe bleibt offen", async () => {
    const { proc, reports, ctx } = harness();
    const adapter = createAdapter();
    await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go" }, ctx);
    proc.pushLines([started("d7e8f9a0", "Gate", "local_bash"), updated("d7e8f9a0", "pending"), updated("d7e8f9a0", "running"), updated("d7e8f9a0", "completed")].join(""));
    await waitFor(() => reports.length >= 2);
    expect(reports).toEqual([
      { id: "task:d7e8f9a0", kind: "job", state: "running", label: "Gate" },
      { id: "task:d7e8f9a0", kind: "job", state: "completed" },
    ]);
    proc.exitWith(0);
  });

  /** Die Meldung einer unbekannten Form — der Weg, auf dem der Adapter Unbekanntes sichtbar macht. */
  const unknown = (events: readonly EmittedEvent[]) =>
    events.filter((event) => event.type === "system" && "kind" in event.payload && event.payload.kind === "claude.unknown_task_event");

  it("eine Aufgabenmeldung ohne task_id wird sichtbar gemeldet, nicht still verworfen (AC-P123-12)", async () => {
    const { proc, reports, ctx } = harness();
    const adapter = createAdapter();
    await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go" }, ctx);
    proc.pushLines([
      line({ type: "system", subtype: "task_started", description: "ohne Kennung", task_type: "local_bash", session_id: "s9" }),
      line({ type: "system", subtype: "task_notification", status: "completed", summary: "ohne Kennung", session_id: "s9" }),
    ].join(""));
    await waitFor(() => unknown(ctx.events).length >= 2);
    expect(reports).toEqual([]);
    expect(unknown(ctx.events).map((event) => event.summary)).toEqual([
      "claude: Aufgabenmeldung ohne Kennung (task_started) — Hintergrundarbeit nicht im Register",
      "claude: Aufgabenmeldung ohne Kennung (task_notification) — Hintergrundarbeit nicht im Register",
    ]);
    expect(unknown(ctx.events).map((event) => event.payload)).toMatchObject([{ subtype: "task_started" }, { subtype: "task_notification" }]);
    proc.exitWith(0);
  });

  it("ein unbekannter task_-Untertyp wird sichtbar gemeldet, nicht still verworfen (AC-P123-12)", async () => {
    const { proc, reports, ctx } = harness();
    const adapter = createAdapter();
    await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go" }, ctx);
    proc.pushLines(line({ type: "system", subtype: "task_enqueued", task_id: "z9", description: "X", secret: "wert", session_id: "s9" }));
    await waitFor(() => unknown(ctx.events).length >= 1);
    expect(reports).toEqual([]);
    expect(unknown(ctx.events)[0]?.summary).toBe("claude: unbekannte Aufgabenmeldung (task_enqueued) — Hintergrundarbeit nicht im Register");
    // Nur die Feldnamen gehen raus, kein Inhalt.
    expect(unknown(ctx.events)[0]?.payload).toEqual({ kind: "claude.unknown_task_event", subtype: "task_enqueued", task_id: "z9", keys: ["type", "subtype", "task_id", "description", "secret", "session_id"] });
    proc.exitWith(0);
  });
});
