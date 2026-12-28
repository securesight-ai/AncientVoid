import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SwarmFrame} from "@ancientvoid/contracts";
import { type SwarmDispatch, type SwarmPlan, type Swarm, type SwarmTaskPlan } from "@ancientvoid/contracts";
import { tasksFromPlan } from "../../../src/features/swarm/application/engine.ts";
import { SwarmStore, defaultSwarmIo } from "./swarm-app.ts";
import { SwarmCoordinator, type SwarmSessionPort } from "./swarm-app.ts";

export const frame = (over: Partial<SwarmFrame> = {}): SwarmFrame => ({
  adapters: ["codex"],
  coordinatorAdapter: "hermes",
  models: [],
  maxTasks: 8,
  maxDispatchesPerTask: 2,
  maxParallel: 2,
  ...over,
});

export const taskPlan = (id: string, over: Partial<SwarmTaskPlan> = {}): SwarmTaskPlan => ({
  id,
  title: `Task ${id}`,
  prompt: `Prompt für ${id}`,
  adapter: "codex",
  model: null,
  dependsOn: [],
  ...over,
});

export const dispatch = (id: string, generation: number, status: SwarmDispatch["status"] = "active"): SwarmDispatch => ({
  id,
  generation,
  sessionId: `s-${id}`,
  adapter: "codex",
  model: null,
  startedAt: new Date().toISOString(),
  endedAt: null,
  status,
  note: null,
});

export const mkRun = (plan: SwarmPlan, fr: SwarmFrame = frame()): Swarm => ({
  id: "run-1",
  title: "Test-Run",
  goal: "Ein Ziel",
  project: "p",
  frame: fr,
  planSource: "given",
  coordinatorSessionId: null,
  origin: null,
  status: "running",
  tasks: tasksFromPlan(plan),
  gates: [],
  deliveries: [],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  endedAt: null,
});

/** Fake-Port: zählt Sessions, Status pro Session steuerbar, lastAssistant liefert Text. */
export function fakePort() {
  let n = 0;
  const statuses = new Map<string, string>();
  const seqs = new Map<string, number>();
  // Jede gesetzte Antwort ist eine neue Nachricht, auch wenn sie wortgleich ist.
  const texts = new (class extends Map<string, string> {
    override set(id: string, text: string): this {
      seqs.set(id, (seqs.get(id) ?? 0) + 1);
      return super.set(id, text);
    }
  })();
  const created: string[] = [];
  const port: SwarmSessionPort = {
    async create() {
      const id = `sess-${++n}`;
      created.push(id);
      statuses.set(id, "working");
      return { id };
    },
    async steer() {
      return null;
    },
    async stop() {
      return null;
    },
    async status(sessionId: string) {
      return statuses.get(sessionId) ?? null;
    },
    async lastAssistant(sessionId: string) {
      const text = texts.get(sessionId);
      return text === undefined ? null : { text, bytes: text.length, blobRef: null, seq: seqs.get(sessionId) ?? 0 };
    },
    async writeBlob() {
      return "blob:1";
    },
  };
  return { port, statuses, texts, created };
}

export const startInput = (plan: SwarmPlan | null) => ({
  title: "Run",
  goal: "Ziel",
  project: "p",
  frame: frame(),
  plan,
});

export async function setup(plan: SwarmPlan | null, pollMs = 3_600_000) {
  const dir = mkdtempSync(join(tmpdir(), "av-p40-"));
  const store = new SwarmStore(dir, defaultSwarmIo());
  await store.init();
  const fake = fakePort();
  const orch = new SwarmCoordinator(store, fake.port, { pollMs, io: defaultSwarmIo() });
  const run = await orch.start(startInput(plan), "tester");
  return { dir, store, fake, orch, run };
}
