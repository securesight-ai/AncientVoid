import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { WorkerProcess } from "@ancientvoid/contracts";

const here = dirname(fileURLToPath(import.meta.url));

export function loadFixture(name: string): string {
  return readFileSync(join(here, "fixtures", name), "utf8");
}

/** A WorkerProcess that replays fixed stdout content, chunked to test the
 * adapter's own NDJSON line-buffering across chunk boundaries. */
export function fakeClaudeProcess(content: string, chunkSize = content.length, exitCode: number | null = 0): WorkerProcess {
  const stdoutCbs = new Set<(chunk: string) => void>();
  const exitCbs = new Set<(code: number | null) => void>();
  // setTimeout, not queueMicrotask: a real child process can't produce
  // stdout before the caller even gets the WorkerProcess handle back and
  // calls onStdout() on it. A microtask can fire that early (it raced
  // ahead of attach()'s registration in practice) — a macrotask can't.
  setTimeout(async () => {
    for (let i = 0; i < content.length; i += chunkSize) {
      const chunk = content.slice(i, i + chunkSize);
      for (const cb of stdoutCbs) cb(chunk);
      await new Promise((r) => setTimeout(r, 0));
    }
    for (const cb of exitCbs) cb(exitCode);
  }, 0);
  return {
    onStdout: (cb) => stdoutCbs.add(cb),
    onStderr: () => undefined,
    onExit: (cb) => exitCbs.add(cb),
    write: () => undefined,
    kill: async () => undefined,
    exited: () => new Promise((resolve) => exitCbs.add((code) => resolve({ code }))),
  };
}

/** ADR-0098: the streaming-input claude process — stays alive across turn
 * ends, records stdin writes, and lets the test drive stdout/exit by hand. */
export function fakeStreamingClaude(stdinMode: "pipe" | "tty" = "pipe"): WorkerProcess & { writes: string[]; pushLines: (lines: string) => void; exitWith: (code: number | null) => void } {
  const writes: string[] = [];
  let exitResolve: (value: { code: number | null }) => void = () => {};
  const stdoutCbs = new Set<(chunk: string) => void>();
  const exitCbs = new Set<(code: number | null) => void>();
  const exited = new Promise<{ code: number | null }>((resolve) => {
    exitResolve = resolve;
  });
  let closed = false;
  const finish = (code: number | null): void => {
    if (closed) return;
    closed = true;
    exitResolve({ code });
    for (const cb of exitCbs) cb(code);
  };
  return {
    pid: 4242,
    stdinMode,
    writes,
    pushLines: (lines) => {
      for (const cb of stdoutCbs) cb(lines);
    },
    exitWith: finish,
    onStdout: (cb) => stdoutCbs.add(cb),
    onStderr: () => undefined,
    onExit: (cb) => exitCbs.add(cb),
    write: (data) => {
      writes.push(data);
    },
    kill: async () => finish(0),
    exited: () => exited,
  };
}

/** One turn's end, fixture-shaped: session_id d154ee1b-… like trivial-text.jsonl. */
export const RESULT_LINE = JSON.stringify({
  type: "result",
  subtype: "success",
  is_error: false,
  result: "ok",
  session_id: "d154ee1b-a065-42dc-b523-c5810f077d2d",
  duration_ms: 1,
  num_turns: 1,
  total_cost_usd: 0,
  usage: { input_tokens: 1, output_tokens: 1 },
}) + "\n";

/** The user message the adapter must put on the stdin channel (ADR-0098). */
export function stdinPrompt(line: string): { type: string; message: { role: string; content: string }; parent_tool_use_id: null } {
  return JSON.parse(line);
}

/**
 * ADR-0083 / BUG-0178: claude carries its deltas inside `stream_event` envelopes.
 * The lines below are synthetic (same shape the stand-in in e2e/support/bin/claude
 * speaks) — recorded claude transcripts never carry partial deltas.
 */
export const PARTIAL_STREAM = [
  { type: "system", subtype: "init", session_id: "s9", cwd: "/tmp", tools: ["Bash"], model: "claude-sonnet-5", permissionMode: "default", claude_code_version: "2.1.280" },
  { type: "stream_event", event: { type: "content_block_start", index: 0, content_block: { type: "text" } }, session_id: "s9" },
  { type: "stream_event", event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Live " } }, session_id: "s9" },
  { type: "stream_event", event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "streamt " } }, session_id: "s9" },
  { type: "stream_event", event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Wort für Wort." } }, session_id: "s9" },
  { type: "stream_event", event: { type: "content_block_stop", index: 0 }, session_id: "s9" },
  { type: "assistant", message: { id: "m9", role: "assistant", content: [{ type: "text", text: "Live streamt Wort für Wort." }] }, session_id: "s9" },
  { type: "result", subtype: "success", is_error: false, result: "Live streamt Wort für Wort.", session_id: "s9", num_turns: 1, duration_ms: 5, total_cost_usd: 0, usage: { input_tokens: 3, output_tokens: 6 } },
].map((l) => JSON.stringify(l)).join("\n") + "\n";
