import { type AdapterDescriptor, type AdapterCapabilities } from "@ancientvoid/contracts";
import { z } from "zod";

export const OpencodeConfig = z.object({
  command: z.string().min(1).default("opencode"),
  extraArgs: z.array(z.string()).default([]),
  /** Passed as `--model` when the session does not name one. The live
   * default observed 2026-09-22 was `zai-coding-plan/glm-5.3`. */
  model: z.string().min(1).optional(),
  /** Extra environment for every opencode process — model listing and turns.
   *  ADR-0054/0060 pattern (like ACP/pi): provider keys reach the harness
   *  without landing in the config, e.g. ZAI_API_KEY for GLM. */
  env: z.record(z.string(), z.string()).default({}),
  /** Umgebungsvariable → Datei mit dem Wert (`~/` aufgelöst); Schlüssel stehen so nie in der Config. */
  envFiles: z.record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/), z.string().min(1)).default({}),
  /** ADR-0054 (EPIC-P35 T35.7): listendes Kommando für den Modell-Katalog —
   * Überschreibung des abgeleiteten `<command> models`. */
  modelsCommand: z.array(z.string().min(1)).min(1).optional(),
  /** ADR-0054: Kontextfenster-Overrides — Konfiguration schlägt die kuratierte
   * Tabelle (ADR-0032). */
  contextWindows: z.record(z.string().min(1), z.number().int().positive()).default({}),
});
export type OpencodeConfig = z.infer<typeof OpencodeConfig>;

export function capabilities(cfg: OpencodeConfig): AdapterCapabilities {
  // cost/usage: true — every real step_finish carries a real
  // cost/tokens figure (possibly a genuine $0 on a subscription plan,
  // not "unreported"), verified against two live captures.
  // usage: false — no account-level rate-limit/quota signal observed
  // anywhere in the real capture (unlike claude's rate_limit_event);
  // R9.7, not guessed.
  return { reasoning: true, tools: true, cost: true, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "native",
    // ADR-0036: `opencode --help`: "--session, -s string — Session ID to
    // continue"; buildArgs() passes the same flag on a resumed run.
    // EPIC-P35 T35.3: `hub: true` — `--session` continuation live belegt
    // (2026-09-23, Tetris-Handlauf), die promptlose Übernahme (start ohne
    // Prompt) ist der Idle-Pfad wie recover() ohne Worker.
    resume: { argv: ["opencode", "--session", "{sessionId}"], ref: "native", hub: true },
    // ADR-0140: ein Zug ohne Menschen für Loops — live belegt 01.12.2026 (opencode 2.4.3): `--auto`
    // nimmt alles an, was nicht ausdrücklich verweigert ist; Datei anlegen und committen ohne Rückfrage.
    headless: { argv: [cfg.command, "run", "--auto", "{prompt}"], model: ["--model", "{model}"] },
    features: { followUp: true, interrupt: true, toolGate: cfg.extraArgs.includes("--auto") ? "bypass" : "allowlist", questions: false, modelChoice: "start", modelSwitch: true, permissionModes: [], skills: true, agents: true, images: true, files: true, contextFork: false } };
}

export function describeAdapter(config?: Readonly<Record<string, unknown>>): AdapterDescriptor {
  const cfg = OpencodeConfig.parse(config ?? {});
  return {
    id: "opencode", version: "0.1.0",
    capabilities: () => capabilities(cfg),
    models: true, recover: true,
  };
}
