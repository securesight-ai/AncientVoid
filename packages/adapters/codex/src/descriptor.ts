import { basicFeatures, type AdapterDescriptor, type AdapterCapabilities } from "@ancientvoid/contracts";
import { z } from "zod";
import { headlessForm } from "./headless.ts";

export const CodexConfig = z.object({
  command: z.string().min(1).default("codex"),
  sandbox: z.enum(["read-only", "workspace-write", "danger-full-access"]).default("workspace-write"),
  extraArgs: z.array(z.string()).default([]),
  /** Standard-Modell, wenn die Session keins verlangt (spec.model gewinnt). */
  model: z.string().min(1).optional(),
  /** Standard-Reasoning-Aufwand (`model_reasoning_effort`), nur im exec-Modus als -c-Override; app-server liest ihn aus ~/.codex/config.toml. */
  reasoningEffort: z.enum(["minimal", "low", "medium", "high", "xhigh"]).optional(),
  expectedVersion: z.string().optional(),
  autoCompactAtPercent: z.number().int().min(1).max(99).optional(),
  /** T7.2: "app-server" — one persistent `codex app-server` per session with
   * native approvals, questions, model catalog and quota (ADR-0018 §3).
   * "exec" — one `codex exec` per turn, tools only sandboxed. */
  mode: z.enum(["exec", "app-server"]).default("app-server"),
  /** ADR-0054 (EPIC-P35 T35.7): listendes Kommando für den Modell-Katalog.
   * Kein Default — für codex ist keins verifiziert, ohne Config bleibt die
   * Modellwahl freie Eingabe (Durchreichen an die CLI). */
  modelsCommand: z.array(z.string().min(1)).min(1).optional(),
  /** app-server only: when codex asks before a command or file change. */
  approvalPolicy: z.enum(["untrusted", "on-request", "never"]).default("untrusted"),
});
export type CodexConfig = z.infer<typeof CodexConfig>;

export function serverCapabilities(cfg: Pick<CodexConfig, "command" | "approvalPolicy" | "sandbox">): AdapterCapabilities {
  return {
    reasoning: true,
    tools: true,
    cost: true,
    steer: true,
    promptlessStartIdle: true,
    commands: [{ name: "/compact", description: "Codex-Kontext komprimieren", scope: "steer" }],
    usage: true,
    nativeDiscovery: "none",
    nativeResume: "native",
    resume: { argv: ["codex", "resume", "{sessionId}"], ref: "native", hub: true, auto: true },
    headless: headlessForm(cfg.command),
    features: basicFeatures({
      toolGate: cfg.approvalPolicy === "never" ? (cfg.sandbox === "danger-full-access" ? "bypass" : "sandbox") : "native",
      questions: cfg.approvalPolicy !== "never",
      modelChoice: "start", modelSwitch: false, permissionModes: [],
      images: true,
      files: true,
    }),
  };
}

export function capabilities(cfg: CodexConfig): AdapterCapabilities {
  if (cfg.mode === "app-server") return serverCapabilities(cfg);
  // cost: true (T1.11) — codex reports token usage, and pricing.ts
  // estimates a real $ figure from it whenever a session requests a
  // model (spec.model -> --model) that pricing.ts has a rate for.
  // Same honesty standard as reasoning:true above (claimed on the
  // CLI's documented capability, not "every session will have a
  // populated value"): a session that never sets spec.model, or sets
  // one pricing.ts doesn't know, gets no costUsd on its events at all
  // (R9.7 — unbekannt statt geraten, never a guess or a stale $0).
  //
  // usage: false (ADR-0004) — verified absent, not merely
  // unimplemented: no quota/rate-limit event exists anywhere in real
  // `codex exec --json` captures, and neither `codex login status`
  // nor `codex --help` expose any on-demand quota query under a
  // ChatGPT-plan login.
  return { promptDelivery: "next-turn", reasoning: true, tools: true, cost: true, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "native",
    // ADR-0036: `codex --help`: "resume — Resume a previous interactive
    // session"; the adapter drives the same subcommand (index.ts spawn).
    resume: { argv: ["codex", "resume", "{sessionId}"], ref: "native" },
    headless: headlessForm(cfg.command),
    features: {
      followUp: true,
      interrupt: true,
      // ADR-0018: codex exec never asks — tools run inside its sandbox.
      toolGate:
        cfg.sandbox === "danger-full-access" || cfg.extraArgs.includes("--dangerously-bypass-approvals-and-sandbox") ? "bypass" : "sandbox",
      questions: false,
      modelChoice: "start", modelSwitch: false, permissionModes: [],
      skills: false,
      agents: false,
      images: false,
      files: false,
      contextFork: false,
    } };
}

export function describeAdapter(config?: Readonly<Record<string, unknown>>): AdapterDescriptor {
  const cfg = CodexConfig.parse(config ?? {});
  return {
    id: "codex", version: cfg.mode === "app-server" ? "0.2.0" : "0.1.0",
    capabilities: () => capabilities(cfg),
    models: true, recover: true,
  };
}
