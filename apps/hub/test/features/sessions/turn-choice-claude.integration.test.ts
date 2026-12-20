/**
 * EPIC-P117 T117.5 — die Einmalwahl am echten Claude-Adapter, durch den Hub-Weg von T117.4, mit einem
 * steuerbaren CLI-Stub statt eines Prozesses. Der Adapter-Test
 * (packages/adapters/claude/test/one-turn.test.ts) belegt das Argv; hier zählt das Zusammenspiel:
 * Stopp, Einmal-Prozess, Zugende über den Exit, Folgeprompt aus der Warteschlange — und dass die
 * Exit-Heuristik des Hubs (TURN_END_SETTLE_MS) den folgenden Zug nicht vorzeitig beendet.
 */
import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WorkerProcess, WorkerRunner, WorkerSpec } from "@ancientvoid/contracts";
import { createAdapter as createClaude } from "@ancientvoid/adapter-claude";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { createSessionQueue } from "../../../src/features/sessions/infrastructure/sqlite-session-queue.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { waitFor } from "./turn-choice.support.ts";

const NATIVE = "d154ee1b-a065-42dc-b523-c5810f077d2d";
const INIT = `${JSON.stringify({ type: "system", subtype: "init", session_id: NATIVE, cwd: "/tmp", tools: [], model: "claude-haiku-5", permissionMode: "default" })}\n`;
const RESULT = `${JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "ok", session_id: NATIVE, duration_ms: 1, num_turns: 1, total_cost_usd: 0, usage: { input_tokens: 1, output_tokens: 1 } })}\n`;
/** Die dauerhafte Wahl und die Einmalwahl — IDs aus dem Katalog, den der Claude-Adapter meldet. */
const A = "haiku";
const B = "opus";

/** Ein CLI-Stub: Ausgabe und Exit steuert der Test, stdin-Schreibungen werden aufgezeichnet. */
interface Stub extends WorkerProcess {
  pushLines(lines: string): void;
  exitWith(code: number | null): void;
}

function stub(stdinMode: "pipe" | "tty"): Stub {
  const stdout = new Set<(chunk: string) => void>();
  const exits = new Set<(code: number | null) => void>();
  let exitResolve: (value: { code: number | null }) => void = () => undefined;
  const exited = new Promise<{ code: number | null }>((resolve) => {
    exitResolve = resolve;
  });
  let closed = false;
  const finish = (code: number | null): void => {
    if (closed) return;
    closed = true;
    exitResolve({ code });
    for (const cb of exits) cb(code);
  };
  return {
    pid: 4242,
    stdinMode,
    pushLines: (lines) => {
      for (const cb of stdout) cb(lines);
    },
    exitWith: finish,
    onStdout: (cb) => stdout.add(cb),
    onStderr: () => undefined,
    onExit: (cb) => exits.add(cb),
    write: () => undefined,
    kill: async () => finish(0),
    exited: () => exited,
  };
}

/** Ein Worker-Runner, der jeden Spawn als Stub zurückgibt — wie die echten Runner hat nur ein Spawn
 * mit `stdin: "pipe"` einen Eingabekanal (tmux: FIFO); der Einmal-Prozess hat keinen. */
async function claudeHub() {
  const dir = await mkdtemp(join(tmpdir(), "ancientvoid-turnchoice-claude-"));
  const db = new HubDatabase(":memory:");
  const spawned: { spec: WorkerSpec; proc: Stub }[] = [];
  const runner: WorkerRunner = {
    kind: "stub",
    isAvailable: async () => true,
    spawn: async (spec) => {
      const proc = stub(spec.stdin === "pipe" ? "pipe" : "tty");
      spawned.push({ spec, proc });
      return proc;
    },
    list: async () => [],
    killByName: async () => undefined,
    reapOrphans: async () => [],
  };
  const registry = new AdapterRegistry();
  registry.register("claude", (config) => createClaude(config), { claudeDir: join(dir, "kein-transkript"), permissionPrompts: "off" });
  const manager = createSessionManager({ db, events: new EventStore(dir), adapters: registry, workers: runner, queue: createSessionQueue(db) });
  const kinds = async (id: string): Promise<string[]> => (await manager.tail(id, 0)).map((e) => String(e.payload.kind ?? e.type));
  return {
    manager,
    spawned,
    dir,
    kinds,
    models: () => spawned.map(({ spec }) => spec.cmd[spec.cmd.indexOf("--model") + 1]),
    /** Die Session mit ihrem ersten, beendeten Zug auf A. */
    idleSession: async (model?: string): Promise<string> => {
      const { id } = await manager.create({ adapter: "claude", project: dir, prompt: "Erster Zug auf A", ...(model ? { model } : {}) });
      spawned[0]!.proc.pushLines(INIT);
      spawned[0]!.proc.pushLines(RESULT);
      await waitFor(() => manager.get(id)?.status === "idle");
      return id;
    },
    close: async () => {
      await manager.shutdown().catch(() => undefined);
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    },
  };
}

describe("Einmalwahl am Claude-Adapter durch den Hub (ADR-0155 §2, EPIC-P117 T117.5)", () => {
  it("A/B/A: Stopp, Einmal-Prozess mit B, dann der Folgeprompt aus der Warteschlange auf A — der neue Zug wird nicht vorzeitig beendet", async () => {
    const f = await claudeHub();
    try {
      const id = await f.idleSession(A);

      // Die Einmalwahl: der Hub stoppt den laufenden Prozess und öffnet mit dem Einmal-Prozess neu.
      const ack = await f.manager.steer(id, { kind: "prompt", text: "Frage an B", model: B }, "phone", { inputId: "einmal-1" });
      expect(ack.ok).toBe(true);
      expect(f.spawned).toHaveLength(2);
      expect(f.spawned[1]!.spec.cmd).toEqual(expect.arrayContaining(["--resume", NATIVE, "--model", B]));
      expect(f.spawned[1]!.spec.cmd).not.toContain("--input-format");
      expect(f.spawned[1]!.spec.cmd.at(-1)).toContain("Frage an B");
      expect(f.spawned[1]!.spec.stdin).toBeUndefined();
      await waitFor(async () => (await f.kinds(id)).includes("claude.turn_model"));

      // Ein Folgeprompt kommt während B läuft in die Warteschlange.
      expect(await f.manager.steer(id, { kind: "prompt", text: "weiter auf A" }, "phone")).toEqual({ ok: true, detail: "queued" });

      // B endet: result, dann der Exit des Einmal-Prozesses.
      f.spawned[1]!.proc.pushLines(RESULT);
      f.spawned[1]!.proc.exitWith(0);
      await waitFor(() => f.spawned.length === 3);
      expect(f.models()).toEqual([A, B, A]);
      expect(f.spawned[2]!.spec.cmd).toContain("--input-format");
      expect(f.spawned[2]!.spec.stdin).toBe("pipe");

      // Der dritte Zug läuft (kein result). Die Settle-Zeit des Hubs nach dem Exit ist vergangen —
      // der Zug darf weder beendet noch die Session idle sein.
      await new Promise((r) => setTimeout(r, 450));
      expect(f.manager.get(id)?.status).toBe("working");
      const kinds = await f.kinds(id);
      expect(kinds.slice(kinds.lastIndexOf("session.main_turn_start"))).not.toContain("session.turn_end");

      f.spawned[2]!.proc.pushLines(RESULT);
      await waitFor(() => f.manager.get(id)?.status === "idle");
      // Der Status steht vor dem letzten Journaleintrag: auf den dritten Zugabschluss warten, nicht sofort lesen.
      await waitFor(async () => (await f.kinds(id)).filter((kind) => kind === "session.turn_end").length === 3);
      expect((await f.kinds(id)).filter((kind) => kind === "session.turn_end")).toHaveLength(3);
    } finally {
      await f.close();
    }
  });

  it("Fehler im B-Zug: der Einmal-Prozess endet mit Fehler, der Hub führt den Zug als Fehler — der nächste normale Zug läuft auf A", async () => {
    const f = await claudeHub();
    try {
      const id = await f.idleSession(A);
      expect((await f.manager.steer(id, { kind: "prompt", text: "Frage an B", model: B }, "phone")).ok).toBe(true);
      // Live-Form an Claude Code 2.1.351 (unbekanntes Modell): `result.is_error: true`, dann Exit 1.
      f.spawned[1]!.proc.pushLines(`${JSON.stringify({ type: "result", subtype: "success", is_error: true, result: "There's an issue with the selected model.", session_id: NATIVE, duration_ms: 1, num_turns: 1, total_cost_usd: 0 })}\n`);
      f.spawned[1]!.proc.exitWith(1);
      // Sichtbar als Fehler, keine automatische Wiederholung (ADR-0155: kein Ersatz auf A, kein neuer Versuch).
      await waitFor(() => f.manager.get(id)?.status === "error");
      expect(await f.kinds(id)).toContain("provider.error");
      expect(f.spawned).toHaveLength(2);

      expect((await f.manager.steer(id, { kind: "prompt", text: "weiter auf A" }, "phone")).ok).toBe(true);
      await waitFor(() => f.spawned.length === 3);
      expect(f.models()).toEqual([A, B, A]);
    } finally {
      await f.close();
    }
  });

  it("Abbruch: der Hub stoppt während B — kein zweiter Prozess auf dieselbe native Session, danach läuft der nächste Zug auf A", async () => {
    const f = await claudeHub();
    try {
      const id = await f.idleSession(A);
      expect((await f.manager.steer(id, { kind: "prompt", text: "Frage an B", model: B }, "phone")).ok).toBe(true);
      expect(f.spawned).toHaveLength(2);
      expect((await f.manager.stop(id, "phone")).ok).toBe(true);
      expect(f.spawned).toHaveLength(2);

      expect((await f.manager.steer(id, { kind: "prompt", text: "weiter auf A" }, "phone")).ok).toBe(true);
      await waitFor(() => f.spawned.length === 3);
      expect(f.models()).toEqual([A, B, A]);
    } finally {
      await f.close();
    }
  });

  it("ohne dauerhaft gewähltes Modell lehnt der Adapter vor jedem Spawn ab — der Satz steht im Echo", async () => {
    const f = await claudeHub();
    try {
      const id = await f.idleSession();
      const ack = await f.manager.steer(id, { kind: "prompt", text: "Frage an B", model: B }, "phone");
      expect(ack.ok).toBe(false);
      expect(ack.detail).toContain("dauerhaft gewähltes Modell");
      expect(f.spawned).toHaveLength(1);
    } finally {
      await f.close();
    }
  });
});
