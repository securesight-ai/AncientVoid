import { describe, expect, it } from "vitest";
import { MAX_EVENT_PAYLOAD_BYTES } from "@ancientvoid/contracts";
import { progressTasks } from "../src/plan.ts";

/** EPIC-P96 UI-1: Aufgabenliste in `loop.progress` — K5 hält, egal wie lang das Epic ist. */
describe("progressTasks (K5)", () => {
  const labels = new Map(Array.from({ length: 60 }, (_, i) => [`T96.${i + 1}`, "Aufgabe mit langem Text ".repeat(4)] as const));
  const total = [...labels.keys()];
  const envelope = { source: "ralph-hub", epic: "EPIC-P96", done: 2, total: 60, status: "running", step: "T96.3", turns: 7 };

  it("60 lange Aufgaben: der Payload bleibt unter MAX_EVENT_PAYLOAD_BYTES, done/total/current stimmen weiter", () => {
    const tasks = progressTasks(total, new Set(["T96.1", "T96.2"]), "T96.3", labels, envelope);
    expect(JSON.stringify({ ...envelope, tasks }).length).toBeLessThanOrEqual(MAX_EVENT_PAYLOAD_BYTES);
    expect(tasks.length).toBeLessThan(60);
    expect(tasks.length).toBeGreaterThan(20);
    expect(tasks[0]).toEqual({ id: "T96.1", text: labels.get("T96.1")!.slice(0, 80), status: "done" });
    expect(tasks[1]).toMatchObject({ id: "T96.2", status: "done" });
    expect(tasks[2]).toMatchObject({ id: "T96.3", status: "current" });
    expect(tasks[3]).toMatchObject({ id: "T96.4", status: "open" });
  });

  it("ein kleines Epic wird nicht gekürzt; ohne Label steht die Kennung als Text", () => {
    const small = total.slice(0, 5);
    const tasks = progressTasks(small, new Set(), undefined, new Map(), envelope);
    expect(tasks.map((t) => t.id)).toEqual(small);
    expect(tasks.every((t) => t.text === t.id)).toBe(true);
  });
});
