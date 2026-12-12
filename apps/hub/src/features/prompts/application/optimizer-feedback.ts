import { join } from "node:path";
import { promptsIo } from "./io-defaults.ts";

/**
 * T3.9 (EPIC-P3 §3 "Learning-Loop (lokal)"): every time a user accepts or
 * discards the T1.5-8 prompt optimizer's suggestion, that decision is
 * appended here — the raw material a later, periodic revision of the
 * optimizer's own system prompt (enhance.ts's `INSTRUCTION`) would read.
 *
 * EPIC-P112 T112.31: Datei-I/O hinter PromptsIo (kein node:fs in presentation).
 */

export interface OptimizerFeedbackEntry {
  ts: string;
  adapter: string;
  project: string;
  original: string;
  enhanced: string;
  decision: "accepted" | "rejected";
  costUsd?: number;
  latencyMs: number;
  /** EPIC-P68: "local" or the adapter id that wrote the suggestion. */
  engine?: string;
}

function feedbackPath(dataDir: string): string {
  return join(dataDir, "prompt-optimizer-feedback.jsonl");
}

export async function appendOptimizerFeedback(
  dataDir: string,
  entry: Omit<OptimizerFeedbackEntry, "ts">,
): Promise<void> {
  const io = promptsIo();
  await io.mkdir(dataDir, { recursive: true });
  const full: OptimizerFeedbackEntry = { ts: new Date().toISOString(), ...entry };
  await io.appendFileUtf8(feedbackPath(dataDir), JSON.stringify(full) + "\n");
}

/** Exposed for a future revision job and for tests — never sent anywhere. */
export async function readOptimizerFeedback(dataDir: string): Promise<OptimizerFeedbackEntry[]> {
  let raw: string;
  try {
    raw = await promptsIo().readFileUtf8(feedbackPath(dataDir));
  } catch {
    return [];
  }
  return raw
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as OptimizerFeedbackEntry);
}
