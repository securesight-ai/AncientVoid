import { describe, it, expect } from "vitest";
import { join } from "node:path";
import { makeRecordingContext, waitFor } from "@ancientvoid/adapter-testkit";
import { createAdapter } from "../src/index.ts";
import { loadFixture, fakeClaudeProcess, fakeStreamingClaude, RESULT_LINE, stdinPrompt, PARTIAL_STREAM } from "./adapter.support.ts";

describe("Streaming-Input-Prozess (ADR-0098 / BUG-0235)", () => {
  it("capabilities verspricht midTurnInput — Zustellung wählbar wie bei Pi", () => {
    expect(createAdapter().capabilities()).toMatchObject({ promptDelivery: "next-turn", midTurnInput: true, promptlessStartIdle: true });
  });

  it("start() spawnt einen persistenten stdin-Pipe-Prozess; der Prompt geht als NDJSON-Zeile, nie ins Argv", async () => {
    const spawned: { cmd: string[]; opts?: { stdin?: string; persistent?: boolean } }[] = [];
    const turns: string[] = [];
    const proc = fakeStreamingClaude();
    const ctx = makeRecordingContext({
      spawnWorker: async (cmd, opts) => {
        spawned.push({ cmd, ...(opts !== undefined ? { opts } : {}) });
        return proc;
      },
      turn: (state) => turns.push(state),
    });
    await createAdapter().start({ adapter: "claude", project: "/tmp", prompt: "erster Auftrag" }, ctx);

    expect(spawned).toHaveLength(1);
    expect(spawned[0]!.cmd).toContain("--input-format");
    expect(spawned[0]!.cmd[spawned[0]!.cmd.indexOf("--input-format") + 1]).toBe("stream-json");
    expect(spawned[0]!.cmd).not.toContain("erster Auftrag");
    expect(spawned[0]!.opts).toMatchObject({ stdin: "pipe", persistent: true });
    expect(proc.writes).toHaveLength(1);
    expect(stdinPrompt(proc.writes[0]!)).toEqual({
      type: "user",
      message: { role: "user", content: "erster Auftrag" },
      parent_tool_use_id: null,
    });
    expect(proc.writes[0]).toMatch(/\n$/);
    expect(turns).toEqual(["working"]);
  });

  it("BUG-0235/ADR-0074: steer(prompt) schreibt in den LAUFENDEN Prozess — kein Zweitprozess, auch mitten im Zug", async () => {
    const spawned: string[][] = [];
    const proc = fakeStreamingClaude();
    const ctx = makeRecordingContext({
      spawnWorker: async (cmd) => {
        spawned.push(cmd);
        return proc;
      },
    });
    const adapter = createAdapter();
    const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "erster Auftrag" }, ctx);

    // Kein result bisher — der Zug „läuft“. Der Zwischenruf geht trotzdem raus.
    const ack = await adapter.steer(handle, { kind: "prompt", text: "zwischenruf: mach weiter so" }, ctx);
    expect(ack.ok).toBe(true);
    expect(spawned).toHaveLength(1);
    expect(proc.writes).toHaveLength(2);
    expect(stdinPrompt(proc.writes[1]!).message.content).toBe("zwischenruf: mach weiter so");
  });

  it("result im Stream meldet ctx.turn(idle) — die Queue des Hubs kann sofort weiterlaufen", async () => {
    const turns: string[] = [];
    const proc = fakeStreamingClaude();
    const ctx = makeRecordingContext({
      spawnWorker: async () => proc,
      turn: (state) => turns.push(state),
    });
    const adapter = createAdapter();
    const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "eins" }, ctx);
    proc.pushLines(RESULT_LINE);
    await waitFor(() => turns.includes("idle"));
    expect(turns).toEqual(["working", "idle"]);

    // Nächster Zug: derselbe Prozess, kein Respawn.
    await adapter.steer(handle, { kind: "prompt", text: "zwei" }, ctx);
    expect(proc.writes).toHaveLength(2);
    expect(turns).toEqual(["working", "idle", "working"]);
  });

  it("BUG-0394: result-Zeile ohne Newline vor dem Exit — die Restzeile wird beim Prozessende verarbeitet und beendet den Zug", async () => {
    const turns: string[] = [];
    const proc = fakeStreamingClaude();
    const ctx = makeRecordingContext({ spawnWorker: async () => proc, turn: (state) => turns.push(state) });
    await createAdapter().start({ adapter: "claude", project: "/tmp", prompt: "eins" }, ctx);
    proc.pushLines(`${JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "fertig" }] } })}\n`);
    proc.pushLines(RESULT_LINE.trimEnd()); // letzte Zeile ohne \n, dann Exit 0
    proc.exitWith(0);
    await proc.exited();

    expect(turns).toEqual(["working", "idle"]);
    const results = ctx.events.filter((e) => (e.payload as { kind?: string }).kind === "claude.result");
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ type: "system", payload: { isError: false, numTurns: 1 } });
  });

  it("BUG-0394: abgeschnittene Restzeile (kein JSON) vor dem Exit meldet wie jede andere Nicht-JSON-Zeile „claude: non-JSON stdout line“", async () => {
    const proc = fakeStreamingClaude();
    const ctx = makeRecordingContext({ spawnWorker: async () => proc });
    await createAdapter().start({ adapter: "claude", project: "/tmp", prompt: "eins" }, ctx);
    const cut = RESULT_LINE.slice(0, 40);
    proc.pushLines(cut); // mitten in der Zeile abgebrochen, kein \n
    proc.exitWith(0);
    await proc.exited();

    expect(ctx.events.filter((e) => e.summary === "claude: non-JSON stdout line")).toEqual([
      { type: "system", summary: "claude: non-JSON stdout line", payload: { line: cut } },
    ]);
  });

  it("BUG-0394: TTY-Pfad — die Restzeile eines übernommenen Prozesses vor Exit 0 läuft durch denselben Puffer und liefert ihre Events", async () => {
    const turns: string[] = [];
    const proc = fakeStreamingClaude("tty");
    const ctx = makeRecordingContext({ adoptWorker: async () => proc, turn: (state) => turns.push(state) });
    await createAdapter().recover!("s1", 0, ctx);
    proc.pushLines(RESULT_LINE.trimEnd());
    proc.exitWith(0);
    await proc.exited();

    expect(turns).toEqual(["idle"]);
    expect(ctx.events.filter((e) => (e.payload as { kind?: string }).kind === "claude.result")).toHaveLength(1);
  });

  it("Inhalt nach einem result ohne neuen Prompt meldet wieder ctx.turn(working), das nächste result beendet ihn (Hänger auf „arbeitet“)", async () => {
    const turns: string[] = [];
    const proc = fakeStreamingClaude();
    const ctx = makeRecordingContext({ spawnWorker: async () => proc, turn: (state) => turns.push(state) });
    await createAdapter().start({ adapter: "claude", project: "/tmp", prompt: "eins" }, ctx);
    proc.pushLines(RESULT_LINE);
    await waitFor(() => turns.includes("idle"));
    // Claude setzt von selbst fort (z. B. nach einer Hintergrundjob-Meldung).
    proc.pushLines(JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "weiter" }] } }) + "\n");
    await waitFor(() => turns.length === 3);
    expect(turns).toEqual(["working", "idle", "working"]);
    // weiterer Inhalt desselben Zugs meldet nicht erneut
    proc.pushLines(JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "noch mehr" }] } }) + "\n");
    proc.pushLines(RESULT_LINE);
    await waitFor(() => turns.length === 4);
    expect(turns).toEqual(["working", "idle", "working", "idle"]);
  });

  it("nach sauberem Exit startet der nächste Prompt einen --resume-Prozess (Prompt weiterhin auf stdin)", async () => {
    const spawned: string[][] = [];
    const procs = [fakeStreamingClaude(), fakeStreamingClaude()];
    const ctx = makeRecordingContext({
      spawnWorker: async (cmd) => {
        spawned.push(cmd);
        return procs[spawned.length - 1]!;
      },
    });
    const adapter = createAdapter();
    const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "first" }, ctx);
    procs[0]!.pushLines(RESULT_LINE); // session_id d154ee1b-… wird übernommen
    procs[0]!.exitWith(0);
    await procs[0]!.exited();

    await adapter.steer(handle, { kind: "prompt", text: "follow up" }, ctx);
    expect(spawned).toHaveLength(2);
    expect(spawned[1]).toContain("--resume");
    expect(spawned[1]).toContain("d154ee1b-a065-42dc-b523-c5810f077d2d");
    expect(spawned[1]).not.toContain("follow up");
    expect(procs[1]!.writes).toHaveLength(1);
    expect(stdinPrompt(procs[1]!.writes[0]!).message.content).toBe("follow up");
  });

  it("Attachments im laufenden Zug: --add-dir ist nicht nachrüstbar → sichtbares Event, Prompt geht trotzdem", async () => {
    const proc = fakeStreamingClaude();
    const ctx = makeRecordingContext({ spawnWorker: async () => proc });
    const adapter = createAdapter();
    const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "los" }, ctx);
    await adapter.steer(handle, {
      kind: "prompt",
      text: "schau dir den Scan an",
      attachments: [{ id: "a".repeat(64), name: "scan.pdf", mimeType: "application/pdf", kind: "pdf", bytes: 2048, path: "/data/att/aaa", text: "egal", method: "pdftotext" }],
    }, ctx);
    expect(ctx.events.some((e) => (e.payload as { kind?: string }).kind === "claude.add_dir_live_skipped")).toBe(true);
    expect(stdinPrompt(proc.writes[1]!).message.content).toContain("/data/att/aaa");
  });
});

describe("Fortsetzen: Wächter und Transkript-Import (Live-Fund 2026-09-28)", () => {
  it("eine nicht-UUID-Resume-Id (Subagent-Transkript) scheitert laut, VOR dem Spawn", async () => {
    let spawned = 0;
    const ctx = makeRecordingContext({ spawnWorker: async () => { spawned += 1; return fakeClaudeProcess(""); } });
    await expect(
      createAdapter().start({ adapter: "claude", project: "/tmp", prompt: "x", args: { resumeSessionId: "agent-a648a44cee0100a8c" } }, ctx),
    ).rejects.toThrow("keine Session-ID");
    expect(spawned).toBe(0);
  });

  it("beim Fortsetzen steht die Transkript-Historie im Tail, bevor der neue Zug läuft", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const sid = "485d0730-cd5d-43a9-8fdb-232219f80f1d";
    const dir = mkdtempSync(join(tmpdir(), "claude-hist-"));
    const munged = process.cwd().replace(/[^a-zA-Z0-9]/g, "-");
    mkdirSync(join(dir, "projects", munged), { recursive: true });
    writeFileSync(join(dir, "projects", munged, `${sid}.jsonl`), loadFixture("tool-use.jsonl"));
    const ctx = makeRecordingContext({ spawnWorker: async () => fakeClaudeProcess(loadFixture("trivial-text.jsonl")) });
    const adapter = createAdapter({ claudeDir: dir });

    await adapter.start({ adapter: "claude", project: "/tmp", prompt: "weiter", args: { resumeSessionId: sid } }, ctx);

    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "claude.transcript_imported"));
    const marker = ctx.events.findIndex((e) => (e.payload as { kind?: string }).kind === "claude.transcript_imported");
    expect(marker).toBeGreaterThanOrEqual(0);
    // imported history: the fixture's tool_use + assistant events arrive after the marker
    expect(ctx.events.slice(marker).some((e) => e.type === "tool_use")).toBe(true);
    expect(ctx.events.slice(marker).some((e) => e.type === "assistant")).toBe(true);
    // and the new turn runs on top
    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "claude.result"));
    const result = ctx.events.findIndex((e) => (e.payload as { kind?: string }).kind === "claude.result");
    expect(result).toBeGreaterThan(marker);
  });

  it("ADR-0040: eine Übernahme ohne Prompt startet keinen Prozess — der nächste Zug setzt fort", async () => {
    const sid = "485d0730-cd5d-43a9-8fdb-232219f80f1d";
    const calls: string[][] = [];
    const ctx = makeRecordingContext({ spawnWorker: async (cmd) => { calls.push(cmd); return fakeClaudeProcess(loadFixture("trivial-text.jsonl")); } });
    const adapter = createAdapter({ claudeDir: "/nirgendwo" });
    const handle = await adapter.start({ adapter: "claude", project: "/tmp", args: { resumeSessionId: sid } }, ctx);
    expect(calls).toHaveLength(0);
    await adapter.steer(handle, { kind: "prompt", text: "weiter" }, ctx);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("--resume");
    expect(calls[0]).toContain(sid);
    expect(calls[0]).not.toContain("--fork-session");
  });

  it("ADR-0040: forkSession setzt nur den ersten Zug als Kopie fort, danach läuft die Kopie selbst", async () => {
    const sid = "485d0730-cd5d-43a9-8fdb-232219f80f1d";
    const calls: string[][] = [];
    const ctx = makeRecordingContext({ spawnWorker: async (cmd) => { calls.push(cmd); return fakeClaudeProcess(loadFixture("trivial-text.jsonl")); } });
    const adapter = createAdapter({ claudeDir: "/nirgendwo" });
    const handle = await adapter.start({ adapter: "claude", project: "/tmp", args: { resumeSessionId: sid, forkSession: true } }, ctx);
    await adapter.steer(handle, { kind: "prompt", text: "eins" }, ctx);
    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "claude.result"));
    await adapter.steer(handle, { kind: "prompt", text: "zwei" }, ctx);
    expect(calls[0]).toContain("--fork-session");
    expect(calls[1]).not.toContain("--fork-session");
  });

  it("ADR-0040: forkSession mit Prompt forkt schon beim Start", async () => {
    const sid = "485d0730-cd5d-43a9-8fdb-232219f80f1d";
    const calls: string[][] = [];
    const ctx = makeRecordingContext({ spawnWorker: async (cmd) => { calls.push(cmd); return fakeClaudeProcess(loadFixture("trivial-text.jsonl")); } });
    await createAdapter({ claudeDir: "/nirgendwo" }).start({ adapter: "claude", project: "/tmp", prompt: "los", args: { resumeSessionId: sid, forkSession: true } }, ctx);
    expect(calls[0]).toContain("--fork-session");
  });

  it("ohne Transkript gibt es eine sichtbare Notiz statt Stillstand", async () => {
    const sid = "00000000-0000-4000-8000-000000000000";
    const ctx = makeRecordingContext({ spawnWorker: async () => fakeClaudeProcess(loadFixture("trivial-text.jsonl")) });
    await createAdapter({ claudeDir: "/nirgendwo" }).start({ adapter: "claude", project: "/tmp", prompt: "weiter", args: { resumeSessionId: sid } }, ctx);
    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "claude.transcript_missing"));
  });
});

describe("claude adapter — echte Deltas als Live-Frames (ADR-0083)", () => {
  it("frames gehen raus, bevor der Block eintrifft, und der Block kommt genau einmal", async () => {
    let spawned: string[] = [];
    const ctx = makeRecordingContext({
      spawnWorker: async (cmd) => {
        spawned = cmd;
        return fakeClaudeProcess(PARTIAL_STREAM, 60);
      },
    });
    await createAdapter().start({ adapter: "claude", project: "/tmp", prompt: "STREAM" }, ctx);
    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "claude.result"));

    // ADR-0083: der Hub kann Frames — der Adapter verlangt dafuer Teil-Nachrichten.
    expect(spawned).toContain("--include-partial-messages");

    const text = ctx.frames.map((f) => f.text).join("");
    expect(text).toBe("Live streamt Wort für Wort.");
    expect(ctx.frames.every((f) => f.stream === "assistant" && f.turnId.length > 0)).toBe(true);
    expect(ctx.frames.map((f) => f.seq)).toEqual(ctx.frames.map((_, i) => i));
    expect(ctx.frames.at(-1)!.final).toBe(true);
    expect(ctx.frames.slice(0, -1).every((f) => !f.final)).toBe(true);

    // Kein Doppellauf: der Block bleibt das eine dauerhafte assistant-Ereignis,
    // und die erkannten Deltas hinterlassen keine "stream envelope"-Rausch-Ereignisse.
    expect(ctx.events.filter((e) => e.type === "assistant")).toHaveLength(1);
    expect(ctx.events.some((e) => e.summary.includes("stream envelope"))).toBe(false);
  });

  it("ohne Stream-Kanal bleibt alles beim Alten: kein Frame, Block bleibt erhalten", async () => {
    const ctx = makeRecordingContext({ spawnWorker: async () => fakeClaudeProcess(PARTIAL_STREAM, 60) });
    delete ctx.stream; // ADR-0083: ein Hub ohne Frame-Kanal
    await createAdapter().start({ adapter: "claude", project: "/tmp", prompt: "STREAM" }, ctx);
    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "claude.result"));
    expect(ctx.frames).toHaveLength(0);
    expect(ctx.events.filter((e) => e.type === "assistant")).toHaveLength(1);
    const joined = ctx.events.filter((e) => e.type === "assistant").map((e) => JSON.stringify(e.payload)).join("");
    expect(joined).toContain("Live streamt Wort für Wort.");
  });
});
