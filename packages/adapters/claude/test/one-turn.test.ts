import { describe, it, expect } from "vitest";
import { makeRecordingContext } from "@ancientvoid/adapter-testkit";
import type { SessionHandle, SpawnOptions } from "@ancientvoid/contracts";
import { createAdapter } from "../src/index.ts";
import { RESULT_LINE, fakeStreamingClaude } from "./adapter.support.ts";

/**
 * EPIC-P117 T117.5 / ADR-0155 §2 — der Einmalzug am Claude-Adapter, gemessen an Claude Code 2.1.351
 * (2026-12-17, /tmp/opencode/p117/live-probe-t117-5.md): `--resume <id> --model B` läuft auf B, und die
 * CLI merkt sich das Modell der letzten Zug — der nächste normale Start muss A ausdrücklich übergeben.
 * Der Ablauf `restart` des Hubs (T117.4): Stopp über den normalen Weg, dann `start()` mit den internen
 * Argumenten `args.turnModel`/`args.oneTurn` und `spec.model` = die dauerhafte Wahl.
 */

type Stub = ReturnType<typeof fakeStreamingClaude>;
const NATIVE = "d154ee1b-a065-42dc-b523-c5810f077d2d";
const INIT = `${JSON.stringify({ type: "system", subtype: "init", session_id: NATIVE, cwd: "/tmp", tools: [], model: "claude-a-1", permissionMode: "default" })}\n`;
const ERROR_RESULT = `${JSON.stringify({ type: "result", subtype: "success", is_error: true, result: "There's an issue with the selected model (b).", session_id: NATIVE, duration_ms: 1, num_turns: 1, total_cost_usd: 0 })}\n`;

/** `--model` und sein Wert je Spawn — die Reihe ist der Beleg für A/B/A. */
const modelsOf = (spawned: { cmd: string[] }[]): (string | undefined)[] => spawned.map(({ cmd }) => cmd[cmd.indexOf("--model") + 1]);

function hub(config?: Readonly<Record<string, unknown>>) {
  const spawned: { cmd: string[]; opts: SpawnOptions | undefined; at: number }[] = [];
  const procs: Stub[] = [];
  const turns: string[] = [];
  const ctx = makeRecordingContext({
    spawnWorker: async (cmd, opts) => {
      const proc = fakeStreamingClaude();
      spawned.push({ cmd, opts, at: Date.now() });
      procs.push(proc);
      return proc;
    },
    turn: (state) => turns.push(state),
  });
  const adapter = createAdapter({ claudeDir: "/tmp/t117-5-kein-transkript", ...config });
  const oneTurnSpec = (model: string | undefined, args: Record<string, unknown> = {}) => ({
    adapter: "claude",
    project: "/tmp",
    prompt: "Frage an B",
    ...(model === undefined ? {} : { model }),
    args: { resumeSessionId: NATIVE, turnModel: "b", oneTurn: true, ...args },
  });
  /** Der erste normale Zug auf A; die CLI meldet ihre native Session. */
  const turnA = async (model?: string): Promise<SessionHandle> => {
    const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "erster Zug", ...(model === undefined ? {} : { model }) }, ctx);
    procs.at(-1)!.pushLines(INIT);
    return handle;
  };
  /** Der Ablauf `restart`: Stopp, dann Einmalzug. */
  const restart = async (model: string | undefined, args: Record<string, unknown> = {}): Promise<SessionHandle> => {
    await adapter.stop(await turnA(model), ctx);
    return adapter.start(oneTurnSpec(model, args), ctx) as Promise<SessionHandle>;
  };
  /** Der Einmalzug endet: result, dann der Exit — zurück kommt der Zeitpunkt, an dem der Adapter den Exit sah. */
  const endOneTurn = async (lines = RESULT_LINE, code: 0 | 1 = 0): Promise<number> => {
    const proc = procs.at(-1)!;
    proc.pushLines(lines);
    proc.exitWith(code);
    await proc.exited();
    return Date.now();
  };
  return { adapter, ctx, spawned, procs, turns, oneTurnSpec, turnA, restart, endOneTurn };
}

describe("claude adapter — Einmalzug (ADR-0155 §2, T117.5)", () => {
  it("meldet die Fähigkeit: turnModel restart", () => {
    expect(createAdapter().capabilities().features.turnModel).toBe("restart");
  });

  it("Erfolg — Argv von drei Spawns: A, B, A", async () => {
    const h = hub();
    const handle = await h.restart("a");
    expect(h.spawned).toHaveLength(2);

    // Spawn 2 — der Einmal-Prozess: `--resume <id> --model B`, Prompt im Argv (kein stdin-Kanal), endet mit dem Zug.
    const oneShot = h.spawned[1]!;
    expect(oneShot.cmd).toEqual(expect.arrayContaining(["--resume", NATIVE, "--model", "b"]));
    expect(oneShot.cmd.filter((a) => a === "--model")).toHaveLength(1);
    expect(oneShot.cmd).not.toContain("--input-format");
    expect(oneShot.cmd.at(-1)).toBe("Frage an B");
    expect(oneShot.opts?.stdin).toBeUndefined();
    expect(oneShot.opts?.persistent ?? false).toBe(false);
    expect(h.procs[1]!.writes).toEqual([]);
    expect(h.ctx.events.filter((e) => (e.payload as { kind?: string }).kind === "claude.turn_model")).toEqual([
      { type: "system", summary: "Claude · Einmalzug mit b", payload: { kind: "claude.turn_model", model: "turn", value: "b" } },
    ]);
    expect(h.turns).toEqual(["working", "working"]);

    await h.endOneTurn();
    expect(h.turns).toEqual(["working", "working", "idle"]);

    // Spawn 3 — der nächste normale Prompt: wieder der Streaming-Prozess mit der dauerhaften Wahl.
    expect((await h.adapter.steer(handle, { kind: "prompt", text: "weiter auf A" }, h.ctx)).ok).toBe(true);
    expect(h.spawned).toHaveLength(3);
    expect(h.spawned[2]!.cmd).toEqual(expect.arrayContaining(["--resume", NATIVE, "--input-format", "stream-json"]));
    expect(h.spawned[2]!.opts).toMatchObject({ stdin: "pipe", persistent: true });
    expect(modelsOf(h.spawned)).toEqual(["a", "b", "a"]);
  });

  it("Fehler im B-Zug — der Prozess endet mit Fehler; der nächste Spawn ist wieder A", async () => {
    const h = hub();
    const handle = await h.restart("a");
    await h.endOneTurn(ERROR_RESULT, 1);
    expect(h.ctx.events.some((e) => (e.payload as { kind?: string; isError?: boolean }).kind === "claude.result" && (e.payload as { isError: boolean }).isError === true)).toBe(true);
    expect(h.ctx.events.some((e) => e.summary === "claude: process exited with code 1")).toBe(true);
    expect((await h.adapter.status(handle)).state).toBe("down");

    // Wie nach einer Unterbrechung: der Hub öffnet neu, mit der dauerhaften Wahl.
    await h.adapter.stop(handle, h.ctx);
    await h.adapter.start({ adapter: "claude", project: "/tmp", prompt: "weiter auf A", model: "a", args: { resumeSessionId: NATIVE } }, h.ctx);
    expect(h.spawned).toHaveLength(3);
    expect(modelsOf(h.spawned)).toEqual(["a", "b", "a"]);
  });

  it("Fehler im B-Zug — ein Prompt an dasselbe Handle startet den nächsten Zug ebenfalls auf A", async () => {
    const h = hub();
    const handle = await h.restart("a");
    await h.endOneTurn(ERROR_RESULT, 1);
    expect((await h.adapter.steer(handle, { kind: "prompt", text: "weiter auf A" }, h.ctx)).ok).toBe(true);
    expect(modelsOf(h.spawned)).toEqual(["a", "b", "a"]);
    expect((await h.adapter.status(handle)).state).toBe("healthy");
  });

  it("Abbruch — der Hub stoppt während B: kein zweiter Prozess auf derselben nativen Session", async () => {
    const h = hub();
    const handle = await h.restart("a");
    // Kein `result` bisher — der Einmalzug läuft. Ein „Jetzt senden“ erreicht ihn nicht und spawnt nichts.
    const ack = await h.adapter.steer(handle, { kind: "prompt", text: "zwischendurch" }, h.ctx);
    expect(ack.ok).toBe(false);
    expect(ack.detail).toMatch(/Einmalzug/);
    expect(h.spawned).toHaveLength(2);
    expect(h.procs[1]!.writes).toEqual([]);

    await h.adapter.stop(handle, h.ctx);
    expect(h.spawned).toHaveLength(2);
    expect((await h.adapter.status(handle)).state).toBe("down");
  });

  it("nach dem Zugende, vor dem Exit: der nächste Prompt wartet auf den Exit — dann genau ein neuer Prozess", async () => {
    const h = hub();
    const handle = await h.restart("a");
    h.procs[1]!.pushLines(RESULT_LINE);
    const ack = h.adapter.steer(handle, { kind: "prompt", text: "weiter auf A" }, h.ctx);
    await new Promise((r) => setTimeout(r, 0));
    expect(h.spawned).toHaveLength(2);
    h.procs[1]!.exitWith(0);
    expect((await ack).ok).toBe(true);
    expect(h.spawned).toHaveLength(3);
    expect(modelsOf(h.spawned)).toEqual(["a", "b", "a"]);
  });

  it("nach dem Exit des Einmal-Prozesses startet der nächste Prozess erst, wenn die Exit-Heuristik des Hubs abgelaufen ist", async () => {
    const h = hub();
    const handle = await h.restart("a");
    const exitedAt = await h.endOneTurn();
    const ack = h.adapter.steer(handle, { kind: "prompt", text: "weiter auf A" }, h.ctx);
    await new Promise((r) => setTimeout(r, 100));
    // Der Hub wertet den Exit 250 ms lang nach (TURN_END_SETTLE_MS) — so früh dürfte ein neuer persistenter Zug vorzeitig beendet werden.
    expect(h.spawned).toHaveLength(2);
    expect(await ack).toEqual({ ok: true });
    expect(h.spawned).toHaveLength(3);
    expect(h.spawned[2]!.at - exitedAt).toBeGreaterThanOrEqual(390);
    expect(modelsOf(h.spawned)).toEqual(["a", "b", "a"]);
  });

  it("configure während des Einmalzugs ändert nur die dauerhafte Wahl — kein Control-Request an den Einmal-Prozess", async () => {
    const h = hub();
    const handle = await h.restart("a");
    expect((await h.adapter.steer(handle, { kind: "configure", model: "c" }, h.ctx)).ok).toBe(true);
    expect(h.procs[1]!.writes).toEqual([]);
    await h.endOneTurn();
    await h.adapter.steer(handle, { kind: "prompt", text: "weiter" }, h.ctx);
    expect(modelsOf(h.spawned)).toEqual(["a", "b", "c"]);
  });

  it("ohne dauerhaft gewähltes Modell: Ablehnung vor jedem Spawn (die CLI bliebe auf B)", async () => {
    const h = hub();
    await h.adapter.stop(await h.turnA(), h.ctx);
    const before = h.spawned.length;
    await expect(h.adapter.start(h.oneTurnSpec(undefined), h.ctx)).rejects.toThrow(/dauerhaft gewähltes Modell/);
    expect(h.spawned).toHaveLength(before);
    expect(h.ctx.events.some((e) => (e.payload as { kind?: string }).kind === "claude.turn_model")).toBe(false);
  });

  it("unvollständige oder ungültige interne Argumente werden nie still ein normaler Zug", async () => {
    const cases: Record<string, Record<string, unknown>> = {
      "oneTurn ohne turnModel": { turnModel: undefined, oneTurn: true },
      "turnModel ohne oneTurn": { oneTurn: undefined },
      "oneTurn false mit turnModel": { oneTurn: false },
      "leere Modell-ID": { turnModel: "  " },
      "Steuerzeichen in der Modell-ID": { turnModel: "b\n" },
      "falscher Typ": { turnModel: 5 },
      "ohne native Session": { resumeSessionId: undefined },
    };
    for (const [name, args] of Object.entries(cases)) {
      const h = hub();
      await h.adapter.stop(await h.turnA("a"), h.ctx);
      await expect(h.adapter.start(h.oneTurnSpec("a", args), h.ctx), name).rejects.toThrow(/Einmalwahl/);
      expect(h.spawned, name).toHaveLength(1);
    }
  });

  it("für diese Session läuft noch ein Prozess: kein Zweitprozess auf derselben nativen Session (ADR-0074)", async () => {
    const h = hub();
    await h.turnA("a");
    await expect(h.adapter.start(h.oneTurnSpec("a"), h.ctx)).rejects.toThrow(/noch ein Prozess/);
    expect(h.spawned).toHaveLength(1);
  });

  it("ein --model der Registrierung verliert gegen den Einmalzug — genau ein --model, und es ist B", async () => {
    const h = hub({ extraArgs: ["--model", "sonnet", "--verbose-extra"] });
    await h.restart("a");
    expect(modelsOf(h.spawned.slice(1))).toEqual(["b"]);
    expect(h.spawned[1]!.cmd).toContain("--verbose-extra");
  });

  it("ein Prompt, der nicht ins Argv passt, wird vor dem Spawn abgelehnt", async () => {
    const h = hub();
    await h.adapter.stop(await h.turnA("a"), h.ctx);
    await expect(
      h.adapter.start({ ...h.oneTurnSpec("a"), prompt: `x`.repeat(100_001) }, h.ctx),
    ).rejects.toThrow(/zu groß/);
    expect(h.spawned).toHaveLength(1);
  });
});

describe("claude adapter — Wiederanlauf mitten im Einmalzug (K7)", () => {
  /** Hub-Neustart, während der Einmal-Prozess auf B lief: `recover()` nimmt ihn über oder setzt mit der nativen ID fort. */
  function recovered(adopted: Stub | null) {
    const spawned: { cmd: string[] }[] = [];
    const ctx = makeRecordingContext({
      adoptWorker: async () => adopted,
      nativeSessionId: NATIVE,
      model: "a",
      spawnWorker: async (cmd) => {
        spawned.push({ cmd });
        return fakeStreamingClaude();
      },
    });
    return { adapter: createAdapter({ claudeDir: "/tmp/t117-5-kein-transkript" }), ctx, spawned };
  }

  it("der übernommene Einmal-Prozess wird nicht angesteuert; nach seinem Ende startet genau ein Prozess auf A", async () => {
    const adopted = fakeStreamingClaude("tty");
    const { adapter, ctx, spawned } = recovered(adopted);
    const handle = (await adapter.recover!("s1", 0, ctx))!;
    expect((await adapter.steer(handle, { kind: "prompt", text: "weiter auf A" }, ctx)).ok).toBe(false);
    expect(adopted.writes).toEqual([]);
    expect(spawned).toHaveLength(0);
    adopted.exitWith(0);
    await adopted.exited();
    expect((await adapter.steer(handle, { kind: "prompt", text: "weiter auf A" }, ctx)).ok).toBe(true);
    expect(spawned).toHaveLength(1);
    expect(spawned[0]!.cmd).toEqual(expect.arrayContaining(["--resume", NATIVE]));
    expect(modelsOf(spawned)).toEqual(["a"]);
  });

  it("ohne übernommenen Prozess läuft der nächste normale Zug nach dem Neustart auf A, nicht auf dem Einmal-Modell (BUG-0414)", async () => {
    const { adapter, ctx, spawned } = recovered(null);
    const handle = await adapter.recover!("s1", 0, ctx);
    expect((await adapter.steer(handle!, { kind: "prompt", text: "weiter auf A" }, ctx)).ok).toBe(true);
    expect(spawned).toHaveLength(1);
    expect(spawned[0]!.cmd).toEqual(expect.arrayContaining(["--resume", NATIVE, "--input-format", "stream-json"]));
    expect(modelsOf(spawned)).toEqual(["a"]);
    expect(spawned[0]!.cmd).not.toContain("b");
  });
});
