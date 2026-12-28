import { type AdapterDescriptor, type AdapterCapabilities } from "@ancientvoid/contracts";
import { z } from "zod";

export const HermesConfig = z.object({
  command: z.string().min(1).default("hermes"),
  extraArgs: z.array(z.string()).default([]),
  /** ADR-0054 (EPIC-P35 T35.7): listendes Kommando für den Modell-Katalog —
   * ohne Config bleibt die Modellwahl freie Eingabe. */
  modelsCommand: z.array(z.string().min(1)).min(1).optional(),
});
export type HermesConfig = z.infer<typeof HermesConfig>;

export function capabilities(): AdapterCapabilities {
  // Honest, live-verified 2026-10-03:
  // - reasoning: false — -Q emits only the final response, no
  //   thinking/reasoning stream was observed.
  // - tools: true — hermes runs terminal/file tools itself (--yolo);
  //   tool activity itself is not streamed as events (stdout is the
  //   final answer only), but the harness does perform tool calls.
  // - cost/usage: false — no structured signal for either observed.
  // - nativeResume: "native" — verified live via --resume <sid>.
  return {
    promptDelivery: "next-turn",
    reasoning: false,
    tools: true,
    cost: false,
    steer: true,
    usage: false,
    nativeDiscovery: "none",
    nativeResume: "native",
    // ADR-0036: "verified live via --resume <sid>" (P13 hand-run, the
    // comment above) — the exact external continuation invocation.
    // EPIC-P35 T35.3: `hub: true` — promptlose Übernahme bleibt idle, der
    // nächste Prompt setzt mit --resume fort.
    resume: { argv: ["hermes", "--resume", "{sessionId}"], ref: "native", hub: true, auto: true },
    features: {
      followUp: true,
      interrupt: true,
      toolGate: "bypass",
      questions: false,
      modelChoice: "start", modelSwitch: false, permissionModes: [],
      skills: false,
      agents: false,
      images: false,
      files: false,
      contextFork: false,
    },
  };
}

export function describeAdapter(config?: Readonly<Record<string, unknown>>): AdapterDescriptor {
  HermesConfig.parse(config ?? {});
  return {
    id: "hermes", version: "0.1.0",
    capabilities: () => capabilities(),
    models: true, recover: false,
  };
}
