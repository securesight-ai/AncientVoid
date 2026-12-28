import { type AdapterDescriptor, type AdapterCapabilities } from "@ancientvoid/contracts";
import { z } from "zod";

export const ClaudeClipConfig = z.object({
  claudeDir: z.string().min(1).optional(),
  pollIntervalMs: z.number().int().positive().default(1500),
  /** Bounded backfill on start() — same reasoning as cursor-clip's
   * `seedBubbles`: a real transcript can be tens of megabytes (this
   * session's own file is one example); replaying it all into a fresh
   * AncientVoid session tail on every attach would itself be a K5/K7-shaped
   * problem. "Clip" means attach live, see recent context, then follow. */
  seedLines: z.number().int().nonnegative().default(30),
});
export type ClaudeClipConfig = z.infer<typeof ClaudeClipConfig>;

export function capabilities(): AdapterCapabilities {
  // steer: false — read-only observer, cannot send input to Claude
  // Code. cost: false — this transcript format has no aggregate-cost
  // record (no `result` line like the CLI's own `stream-json` output).
  // usage: false — per-message `usage.input_tokens`/`output_tokens`
  // are real but are a per-turn token count, not ADR-0004's
  // account-level utilization+resetsAt window; no rate-limit/quota
  // record was observed anywhere in this transcript format (R9.7 —
  // unbekannt statt geraten, same reasoning as cursor-clip's own
  // capabilities() comment).
  return { reasoning: true, tools: true, cost: false, steer: false, usage: false, nativeDiscovery: "read-only", nativeResume: "none", features: { followUp: false, interrupt: false, toolGate: "none", questions: false, modelChoice: "none", modelSwitch: false, permissionModes: [], skills: false, agents: false, images: false, files: false, contextFork: false } };
}

export function describeAdapter(config?: Readonly<Record<string, unknown>>): AdapterDescriptor {
  ClaudeClipConfig.parse(config ?? {});
  return {
    id: "claude-clip", version: "0.1.0",
    capabilities: () => capabilities(),
    models: false, recover: false,
  };
}
