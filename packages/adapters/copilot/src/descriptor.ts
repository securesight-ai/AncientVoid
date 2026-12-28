import { type AdapterDescriptor, type AdapterCapabilities } from "@ancientvoid/contracts";
import { z } from "zod";

export const CopilotConfig = z.object({
  command: z.string().min(1).default("copilot"),
  extraArgs: z.array(z.string()).default([]),
  /** ADR-0054 (EPIC-P35 T35.7): listendes Kommando für den Modell-Katalog —
   * ohne Config bleibt die Modellwahl freie Eingabe. */
  modelsCommand: z.array(z.string().min(1)).min(1).optional(),
});
export type CopilotConfig = z.infer<typeof CopilotConfig>;

export function capabilities(): AdapterCapabilities {
  // cost: false — no dollar figure anywhere in the real capture, only
  // a "premium requests" count (ADR-0003 honesty: don't invent a $).
  // usage: false — session.usage_checkpoint has no fraction-of-quota +
  // resetsAt (ADR-0004's UsageQuota shape), only cumulative raw
  // counters — R9.7, not guessed into the wrong shape.
  return { reasoning: false, tools: true, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "native",
    // EPIC-P35 T35.3: `hub: true` — die -r-Fortsetzung ist live belegt
    // (README-Kommentar oben, Session-Id bleibt bei Resume identisch);
    // die promptlose Übernahme bleibt wie recover() ohne Worker idle.
    resume: { argv: ["copilot", "--resume", "{sessionId}"], ref: "native", hub: true },
    features: { followUp: true, interrupt: true, toolGate: "bypass", questions: false, modelChoice: "start", modelSwitch: false, permissionModes: [], skills: false, agents: true, images: false, files: false, contextFork: false } };
}

export function describeAdapter(config?: Readonly<Record<string, unknown>>): AdapterDescriptor {
  CopilotConfig.parse(config ?? {});
  return {
    id: "copilot", version: "0.1.0",
    capabilities: () => capabilities(),
    models: true, recover: true,
  };
}
