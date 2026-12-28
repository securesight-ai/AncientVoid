import { type AdapterDescriptor, type AdapterCapabilities } from "@ancientvoid/contracts";
import { z } from "zod";

export const CursorClipConfig = z.object({
  userDir: z.string().min(1).optional(),
  pollIntervalMs: z.number().int().positive().default(2000),
  /** Bounded backfill on start() so a freshly attached session isn't
   * blank — NOT a full history replay (a real conversation can have
   * thousands of bubbles; replaying all of them into an AncientVoid session tail
   * on every hub restart would itself be a K5/K7-shaped problem). "Clip"
   * means attach live, see recent context, then follow — not "replay
   * everything ever said". */
  seedBubbles: z.number().int().nonnegative().default(10),
});
export type CursorClipConfig = z.infer<typeof CursorClipConfig>;

export function capabilities(): AdapterCapabilities {
  // steer: false — this is a read-only observer. reasoning: true real
  // `thinking` blocks exist. cost: false — no dollar figure anywhere
  // in the real capture (`usageData` observed empty). usage: false —
  // `contextTokensUsed`/`contextTokenLimit` are a per-conversation
  // context-window fill level, not ADR-0004's account-level
  // utilization+resetsAt shape; forcing it into UsageQuota would
  // fabricate a reset time that doesn't exist (R9.7).
  return { reasoning: true, tools: true, cost: false, steer: false, usage: false, nativeDiscovery: "read-only", nativeResume: "none", features: { followUp: false, interrupt: false, toolGate: "none", questions: false, modelChoice: "none", modelSwitch: false, permissionModes: [], skills: false, agents: false, images: false, files: false, contextFork: false } };
}

export function describeAdapter(config?: Readonly<Record<string, unknown>>): AdapterDescriptor {
  CursorClipConfig.parse(config ?? {});
  return {
    id: "cursor-clip", version: "0.1.0",
    capabilities: () => capabilities(),
    models: false, recover: false,
  };
}
