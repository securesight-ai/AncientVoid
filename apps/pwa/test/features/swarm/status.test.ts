import { describe, expect, it } from "vitest";
import { Swarm } from "@ancientvoid/contracts";
import { swarmPhase } from "../../../src/features/swarm/domain/status.ts";

function swarm(status: Swarm["status"], patch: Partial<Swarm> = {}): Swarm {
  return {
    id: "s1",
    title: "Swarm",
    goal: "Ziel",
    project: "/tmp/p",
    frame: { adapters: ["dummy"], coordinatorAdapter: null, models: ["m1"], maxTasks: 8, maxDispatchesPerTask: 2, maxParallel: 2 },
    planSource: "given",
    coordinatorSessionId: null,
    origin: null,
    status,
    tasks: [],
    gates: [],
    deliveries: [],
    createdAt: "2026-12-16T10:00:00.000Z",
    updatedAt: "2026-12-16T10:05:00.000Z",
    endedAt: null,
    ...patch,
  };
}

const task: Swarm["tasks"][number] = {
  id: "t1",
  title: "Aufgabe",
  prompt: "Tu",
  adapter: "dummy",
  model: null,
  dependsOn: [],
  status: "done",
  dispatches: [],
  result: null,
};

describe("swarmPhase (EPIC-P103 T103.9)", () => {
  it("leitet die vier Phasen der Schiene ab", () => {
    expect(swarmPhase(swarm("planning"))).toBe("plan");
    expect(swarmPhase(swarm("running"))).toBe("work");
    expect(swarmPhase(swarm("done"))).toBe("review");
    expect(swarmPhase(swarm("done", { archived: true }))).toBe("delivery");
  });

  it("lässt laufende Arbeit gegen das Archiv gewinnen (AC-P103-13)", () => {
    expect(swarmPhase(swarm("running", { archived: true }))).toBe("work");
    expect(swarmPhase(swarm("planning", { archived: true }))).toBe("plan");
  });

  it("behandelt eine Rückfrage als Phase, in der sie entstand", () => {
    expect(swarmPhase(swarm("awaiting_gate"))).toBe("plan");
    expect(swarmPhase(swarm("awaiting_gate", { tasks: [task] }))).toBe("work");
  });

  it("gibt failed und cancelled eine eigene Form, auch archiviert", () => {
    expect(swarmPhase(swarm("failed"))).toBe("failed");
    expect(swarmPhase(swarm("cancelled"))).toBe("cancelled");
    expect(swarmPhase(swarm("failed", { archived: true }))).toBe("failed");
    expect(swarmPhase(swarm("cancelled", { archived: true }))).toBe("cancelled");
  });
});
