import { basicFeatures, type AdapterDescriptor, type AdapterCapabilities } from "@ancientvoid/contracts";
import { z } from "zod";

export const CursorConfig = z.object({
  command: z.string().min(1).default("cursor-agent"),
  extraArgs: z.array(z.string()).default([]),
  /** Live 2026-09-29: ohne --model greift der Konto-Default (Max-Mode-Modell,
   * out of usage → Exit 1). Der CLI-eigene "default" ist auto, nicht was das
   * Konto durchreicht — deshalb explizit auto. */
  model: z.string().min(1).default("auto"),
  mode: z.enum(["ask", "plan"]).optional(),
  /** ADR-0032: curated fallback if the chosen model has no known window. */
  contextWindowTokens: z.number().int().positive().optional(),
});
export type CursorConfig = z.infer<typeof CursorConfig>;

export function capabilities(cfg: CursorConfig): AdapterCapabilities {
  return {
    promptDelivery: "next-turn",
    reasoning: true,
    tools: true,
    // live verified 2026-09-29: cursor-agent reports tokens (camelCase
    // usage) but no cost — "nicht gemeldet" stays honest until it does.
    cost: false,
    steer: true,
    usage: false,
    ...(cfg.contextWindowTokens !== undefined ? { contextWindowTokens: cfg.contextWindowTokens } : {}),
    nativeDiscovery: "none",
    nativeResume: "native",
    // EPIC-P35 / BUG-Weitermachen: `--resume <chatId>` ist der gleiche Pfad
    // wie Follow-up-Steers; hub:true schaltet den Banner-Button frei.
    // Promptloses Weitermachen bleibt idle (kein leerer -p-Zug), nächster Prompt resumed.
    resume: { argv: [cfg.command, "--resume", "{sessionId}"], ref: "native", hub: true, auto: true },
    // ADR-0140: ein Zug ohne Menschen für Loops — live belegt 01.12.2026 (cursor-agent 2026.12.01):
    // Datei anlegen und committen ohne Rückfrage. Ohne die extraArgs der Registrierung (deren
    // Default-Modell ist der Katalog-Default; doppelte Flags blieben).
    headless: { argv: [cfg.command, "-p", "--output-format", "text", "--trust", "--force", ...(cfg.mode ? ["--mode", cfg.mode] : []), "--", "{prompt}"], model: ["--model", "{model}"] },
    features: basicFeatures({ toolGate: cfg.extraArgs.includes("--yolo") || cfg.extraArgs.includes("--force") ? "bypass" : "allowlist", modelChoice: "start" }),
  };
}

export function describeAdapter(config?: Readonly<Record<string, unknown>>): AdapterDescriptor {
  const cfg = CursorConfig.parse(config ?? {});
  return {
    id: "cursor", version: "0.1.0",
    capabilities: () => capabilities(cfg),
    models: true, recover: false,
  };
}
