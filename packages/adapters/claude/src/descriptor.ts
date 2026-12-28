import { type AdapterDescriptor, type AdapterCapabilities } from "@ancientvoid/contracts";
import { ClaudeConfig, PERMISSION_MODES, bypassesPermissions } from "./config.ts";

export function capabilities(cfg: ClaudeConfig): AdapterCapabilities {
  const askHub = cfg.permissionPrompts === "hub" && !bypassesPermissions(cfg.extraArgs);
  // usage: true (ADR-0004) — claude's stream carries a real
  // rate_limit_event with unifiedWindows utilization/resetsAt,
  // verified against real captures (normalize.ts).
  return {
    promptDelivery: "next-turn",
    // ADR-0098 (BUG-0235): der Streaming-Input-Prozess nimmt Meldungen
    // mitten im laufenden Zug an (stdin, injiziert nach dem laufenden
    // Tool-Call) — kein Zweitprozess nötig, ADR-0074 bleibt heil.
    midTurnInput: true,
    // ADR-0098: promptloser Start spawnt nichts — die Session öffnet idle,
    // statt ewig "working" zu hängen (e2e-Fund 2026-11-20).
    promptlessStartIdle: true,
    reasoning: true,
    tools: true,
    cost: true,
    steer: true,
    usage: true,
    ...(cfg.contextWindowTokens !== undefined ? { contextWindowTokens: cfg.contextWindowTokens } : {}),
    nativeDiscovery: "none",
    nativeResume: "native",
    // ADR-0036: `claude --help`: "--resume <session-id>, continues that
    // session" — same flag this adapter itself spawns (start --resume),
    // and the one PcOpenNotice showed live (ADR-0034).
    // EPIC-P35 T35.3: `hub: true` — die promptlose Übernahme (start ohne
    // Prompt bleibt idle, ADR-0040) macht „Weitermachen“ hub-fähig.
    resume: { argv: ["claude", "--resume", "{sessionId}"], ref: "native", hub: true, auto: true },
    // ADR-0042 (EPIC-P25): documented — headless `-p` evaluates slash
    // prompts, picker-based commands excluded (code.claude.com/docs/en/
    // headless + /en/commands: /clear, /compact are argument-based, not
    // pickers). Live verification per CLI is T25.6; until then this is
    // the documented level, honestly marked in docs/adapters.md.
    commands: [
      { name: "/clear", description: "Gesprächsverlauf leeren — neuer Kontext in derselben Session", scope: "both" },
      { name: "/compact", description: "Kontext komprimieren, optional mit Anleitung als Text", scope: "both" },
    ],
    // ADR-0140: ein Zug ohne Menschen für Loops — live belegt 01.12.2026 (Claude Code 2.1.333):
    // ohne --dangerously-skip-permissions fragt `-p` niemanden und committet nicht. Ohne die
    // extraArgs der Registrierung (deren --model ist der Katalog-Default; doppelte Flags blieben).
    headless: { argv: [cfg.command, "-p", "--dangerously-skip-permissions", "{prompt}"], model: ["--model", "{model}"] },
    // ADR-0018. Hub prompts: every tool that needs a decision is asked
    // on the phone (native). Off: `claude -p` denies every tool that
    // would ask — a fixed list (settings/--allowedTools), nobody asked.
    nativeSkills: true,
    features: {
      followUp: true,
      interrupt: true,
      toolGate: bypassesPermissions(cfg.extraArgs) ? "bypass" : askHub ? "native" : "allowlist",
      questions: askHub,
      modelChoice: "start", modelSwitch: true, effortChoice: true, permissionModes: PERMISSION_MODES,
      // ADR-0155 §2 (T117.5): live belegt an Claude Code 2.1.351 (17.12.2026) — `--resume <id> --model B`
      // läuft auf B; der nächste normale Start benennt die dauerhafte Wahl wieder ausdrücklich, weil die CLI
      // das Modell der letzten Zug behält. Ohne dauerhafte Wahl lehnt der Adapter den Einmalzug ab (one-turn.ts).
      turnModel: "restart",
      skills: true,
      agents: true,
      images: true,
      files: true,
      contextFork: false,
      // ADR-0155 §3 (T117.10): live belegt am 17.12.2026 (Claude Code 2.1.351) — Form in isolated.ts.
      isolatedReview: true,
    },
  };
}

export function describeAdapter(config?: Readonly<Record<string, unknown>>): AdapterDescriptor {
  const cfg = ClaudeConfig.parse(config ?? {});
  return {
    id: "claude", version: "0.1.0",
    capabilities: () => capabilities(cfg),
    models: true, recover: true,
  };
}
