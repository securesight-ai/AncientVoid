import { type AdapterDescriptor, type AdapterCapabilities } from "@ancientvoid/contracts";
import { z } from "zod";

export const AiderConfig = z.object({
  command: z.string().min(1).default("aider"),
  extraArgs: z.array(z.string()).default([]),
  /** Standard-Modell; ohne spec.model und ohne dies verweigert der Adapter den Start. */
  model: z.string().min(1).optional(),
  /** OpenAI-kompatibler Endpunkt (setzt OPENAI_API_BASE), z. B. Z.AI für GLM. */
  apiBase: z.string().url().optional(),
  /** Datei mit dem API-Key (setzt OPENAI_API_KEY); `~/` wird aufgelöst. Der Key steht nie in der Config. */
  apiKeyFile: z.string().min(1).optional(),
  /** Beliebige Env für jeden aider-Lauf (litellm-Provider-Keys, z. B. ZAI_API_KEY für
   *  GLM) — dasselbe Muster wie ACP/pi/opencode; Keys via envFiles nie in der Config. */
  env: z.record(z.string(), z.string()).default({}),
  /** Umgebungsvariable → Datei mit dem Wert (`~/` aufgelöst). */
  envFiles: z.record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/), z.string().min(1)).default({}),
});
export type AiderConfig = z.infer<typeof AiderConfig>;

export function capabilities(): AdapterCapabilities {
  // cost/usageQuota: false — analytics-log has tokens, not account windows.
  // Token usage is emitted from `--analytics-log` (P87 T87.4).
  // ADR-0042 (EPIC-P25): documented — `--message` runs in-chat "/"
  // commands too (aider.chat/docs/usage/scripting). scope: start only —
  // followUp is false, there is no steer channel to send them later.
  return {
    reasoning: false,
    tools: true,
    cost: false,
    steer: true,
    usage: false,
    nativeDiscovery: "none",
    nativeResume: "none",
    commands: [
      { name: "/clear", description: "Chat-Historie leeren (Dateien bleiben geladen)", scope: "start" },
      { name: "/reset", description: "Historie leeren und alle Dateien entfernen", scope: "start" },
      { name: "/add", description: "Dateien zur Session hinzufügen (Pfade als Text)", scope: "start" },
      { name: "/tokens", description: "Token-Nutzung anzeigen", scope: "start" },
    ],
    features: { followUp: false, interrupt: true, toolGate: "bypass", questions: false, modelChoice: "start", modelSwitch: false, permissionModes: [], skills: false, agents: false, images: false, files: false, contextFork: false },
  };
}

export function describeAdapter(config?: Readonly<Record<string, unknown>>): AdapterDescriptor {
  AiderConfig.parse(config ?? {});
  return {
    id: "aider", version: "0.1.0",
    capabilities: () => capabilities(),
    models: false, recover: false,
  };
}
