/**
 * EPIC-P109 T109.4: Demo-Swarm für die Produktreise (Echoes M02 „Forge of Agents“).
 * Ein fester Plan als Abhängigkeitsgraph (L → U, L → T) mit einem offenen Gate: Der Verifikations-Worker
 * fragt nach, bevor er weitermacht. Die Antwort ändert nur den Demo-Zustand — es startet nichts.
 * Feste Demo-Texte im Stil des Seeds (Allowlist-Prinzip, AC-P109-2).
 */
import type { Swarm } from "@ancientvoid/contracts";
import type { DemoEvent } from "./tour.ts";

interface Answer {
  status: number;
  body: unknown;
}

const SWARM_ID = "demo-swarm-telemetry";

export interface DemoSwarms {
  handle(method: string, path: string, body: string | undefined): Answer | undefined;
}

/** @param sessionIds Sessions aus der Aufnahme; die Dispatches verlinken auf sie (sonst Platzhalter). */
export function createDemoSwarms(sessionIds: readonly string[], now: () => number, onEvent?: (e: DemoEvent) => void): DemoSwarms {
  const t0 = now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const sid = (i: number) => sessionIds[i] ?? `demo-session-${i + 1}`;
  const dispatch = (task: string, i: number, generation: number, status: "active" | "done", startMin: number, endMin: number | null) => ({
    id: `demo-dispatch-${task}-${generation}`,
    generation,
    sessionId: sid(i),
    adapter: "dummy",
    model: null,
    startedAt: iso(t0 - startMin * 60_000),
    endedAt: endMin === null ? null : iso(t0 - endMin * 60_000),
    status,
    note: null,
  });
  const delivery = {
    taskId: "L",
    dispatchId: "demo-dispatch-L-1",
    generation: 1,
    text: "Parser reads telemetry frames v1 and v2. 14 unit tests pass.",
    bytes: 62,
    blobRef: null,
    deliveredAt: iso(t0 - 9 * 60_000),
  };
  const swarm: Swarm = {
    id: SWARM_ID,
    title: "Telemetry repair",
    goal: "Repair the telemetry parser: read old frames again, show the repaired values and prove it with tests.",
    project: "demo-website",
    frame: { adapters: ["dummy"], coordinatorAdapter: null, models: [], maxTasks: 8, maxDispatchesPerTask: 2, maxParallel: 2 },
    planSource: "given",
    coordinatorSessionId: null,
    status: "awaiting_gate",
    origin: { teamTaskRef: null, actor: "Demo" },
    tasks: [
      {
        id: "L",
        title: "Logic: parse telemetry frames",
        prompt: "Make the parser accept frame versions 1 and 2.",
        adapter: "dummy",
        model: null,
        dependsOn: [],
        status: "done",
        dispatches: [dispatch("L", 0, 1, "done", 20, 9)],
        result: delivery,
      },
      {
        id: "U",
        title: "Interface: show repaired values",
        prompt: "Show the repaired values in the status view.",
        adapter: "dummy",
        model: null,
        dependsOn: ["L"],
        status: "running",
        dispatches: [dispatch("U", 1, 1, "active", 8, null)],
        result: null,
      },
      {
        id: "T",
        title: "Verification: tests for old frames",
        prompt: "Add tests for frame version 1 and run them.",
        adapter: "dummy",
        model: null,
        dependsOn: ["L"],
        status: "pending",
        dispatches: [dispatch("T", 2, 1, "active", 8, null)],
        result: null,
      },
    ],
    gates: [
      {
        id: "demo-gate-1",
        reason: "worker_question",
        question: "Two tests for old frames fail. Should I retry the task with the fix from L, or stop here?",
        options: [
          { label: "Retry with the fix", action: "retry_task" },
          { label: "Continue without", action: "continue" },
        ],
        taskId: "T",
        openedAt: iso(t0 - 3 * 60_000),
        answeredAt: null,
        answer: null,
      },
    ],
    deliveries: [delivery],
    createdAt: iso(t0 - 21 * 60_000),
    updatedAt: iso(t0 - 3 * 60_000),
    endedAt: null,
    archived: false,
  };
  const swarms: Swarm[] = [swarm];
  const touch = (s: Swarm) => {
    s.updatedAt = iso(now());
  };

  return {
    handle(method, path, body) {
      if (method === "GET" && path === "/api/swarms") return { status: 200, body: swarms };
      const one = /^\/api\/swarms\/([^/]+)(?:\/(answer|cancel|archive))?$/.exec(path);
      if (!one) return undefined;
      const s = swarms.find((x) => x.id === decodeURIComponent(one[1]!));
      if (!s) return { status: 404, body: { error: "not_found" } };
      const op = one[2];
      if (method === "GET" && !op) return { status: 200, body: s };
      if (method !== "POST" || !op) return undefined;
      let input: { gateId?: unknown; label?: unknown; archived?: unknown } = {};
      try {
        input = JSON.parse(body ?? "{}") as typeof input;
      } catch {
        return { status: 400, body: { error: "invalid_json" } };
      }
      if (op === "answer") {
        const gate = s.gates.find((g) => g.id === input.gateId);
        if (!gate) return { status: 404, body: { error: "gate_not_found" } };
        if (gate.answeredAt) return { status: 409, body: { error: "already_answered" } };
        const opt = gate.options.find((o) => o.label === input.label);
        if (!opt) return { status: 400, body: { error: "invalid_option" } };
        gate.answeredAt = iso(now());
        gate.answer = opt.label;
        const task = s.tasks.find((x) => x.id === gate.taskId);
        if (task) {
          // Nur der Zustand ändert sich: ein neuer Versuch wird angezeigt, ausgeführt wird nichts.
          const last = task.dispatches[task.dispatches.length - 1];
          if (last) last.status = "stale";
          if (opt.action === "retry_task") task.dispatches.push(dispatch(task.id, 2, (last?.generation ?? 0) + 1, "active", 0, null));
          task.status = "running";
        }
        s.status = "running";
        touch(s);
        onEvent?.("swarm.gate.answered");
        return { status: 200, body: s };
      }
      if (op === "cancel") {
        if (s.status === "cancelled") return { status: 409, body: { error: "already_ended" } };
        s.status = "cancelled";
        s.endedAt = iso(now());
        for (const g of s.gates) if (!g.answeredAt) g.answeredAt = s.endedAt;
        touch(s);
        return { status: 200, body: s };
      }
      s.archived = input.archived === true;
      touch(s);
      return { status: 200, body: s };
    },
  };
}
