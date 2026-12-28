import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { TmuxRunner } from "../src/tmux.ts";

export const hasTmux = (await new TmuxRunner(join(tmpdir(), "probe")).isAvailable()).valueOf();

/** T17.6: rename/set-option from the test side — execTmux is private, tests
 * must not widen the prod API. */
export function tmux0(args: string[]): Promise<void> {
  return new Promise((res, rej) => spawn("tmux", args, { stdio: "ignore" }).on("close", () => res()).on("error", rej));
}

export async function waitUntil(check: () => boolean, timeoutMs = 10_000): Promise<void> {
  const t0 = Date.now();
  while (!check()) {
    if (Date.now() - t0 > timeoutMs) throw new Error("waitUntil: timed out");
    await new Promise((r) => setTimeout(r, 50));
  }
}
