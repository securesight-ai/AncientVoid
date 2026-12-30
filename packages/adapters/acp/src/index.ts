import { basicFeatures, deferAdapter, type Adapter, type AdapterCapabilities } from "@ancientvoid/contracts";
import { ACP_PRESETS, ACP_PRESET_COMMANDS, AcpConfig, MAKI_BRIDGE_COMMANDS } from "./config.ts";
export { ACP_PRESETS, pickModel, type SessionModels } from "./config.ts";

export function createAdapter(config?: Readonly<Record<string, unknown>>): Adapter {
  const cfg = AcpConfig.parse(config ?? {});
  const preset = cfg.preset ? ACP_PRESETS[cfg.preset] : undefined;
  const command = cfg.command ?? (preset ? [...preset.command] : undefined);
  if (!command) throw new Error("acp adapter: config needs `preset` or `command`");
  /** ADR-0018/0061: a preset without a model option (copilot) offers neither a start choice nor a switch. */
  const modelChoice = (): "start" | "none" => (preset && "models" in preset && !preset.models ? "none" : "start");

  return deferAdapter({
    id: "acp",
    version: "0.1.0",

    capabilities(): AdapterCapabilities {
      return {
        promptDelivery: "next-turn",
        ...(cfg.steerMethod ? { midTurnInput: true } : {}),
        reasoning: true,
        tools: true,
        cost: Object.keys(cfg.pricing).length > 0,
        steer: true,
        usage: false,
        ...(cfg.contextWindowTokens !== undefined ? { contextWindowTokens: cfg.contextWindowTokens } : {}),
        ...(cfg.preset === "maki"
          ? cfg.bridgeCommands
            ? { commands: MAKI_BRIDGE_COMMANDS }
            : {}
          : cfg.preset && ACP_PRESET_COMMANDS[cfg.preset]
            ? { commands: ACP_PRESET_COMMANDS[cfg.preset] }
            : {}),
        nativeDiscovery: "none",
        nativeResume: "none",
        // BUG-0101/ADR-0044: maki and omp continue a recorded session through
        // this adapter's protocol — start({args:{resumeSessionId}}) without a
        // prompt loads the old conversation (session/load, ADR-0041 live
        // 2026-10-28: history imported, answered from the adopted context).
        // EPIC-P35 (07.11.2026): opencode meldet loadSession im Handshake und
        // lädt promptlos (live: Resume lud die Konversation, Kontext da). Der
        // Agent endet danach von selbst — seitdem macht dormant-on-exit die
        // Session weckbar: der nächste Prompt startet ihn und lädt erneut
        // (live zweimal belegt, Codewort aus dem Vorzug erinnert).
        // hub:true frees the PWA's „Weitermachen"; argv stays display-only
        // (ADR-0036) with the CLI's real --session flag. Presets without that
        // evidence (dsh, copilot, custom) stay undeclared — the honest state,
        // continuable via prompt.
        ...(cfg.preset === "maki" || cfg.preset === "omp" || cfg.preset === "opencode"
          ? { resume: { argv: [command?.[0] ?? cfg.preset, cfg.preset === "opencode" ? "--session" : "--resume", "{sessionId}"], ref: "native" as const, hub: true as const, auto: true as const } }
          : {}),
        // ADR-0018: tools are asked per call through request_permission —
        // as far as the agent asks (see the presets and docs/harness-matrix.md).
        // T7.10: images as content blocks when the agent says it takes them,
        // otherwise (and for other files) their text.
        features: basicFeatures({ toolGate: cfg.permissions === "hub" ? "native" : "allowlist", images: !(preset && "images" in preset && !preset.images), files: true, modelChoice: modelChoice(), modelSwitch: modelChoice() === "start", ...(cfg.effortChoice ? { effortChoice: true } : {}), ...(cfg.planTool ? {} : { planReport: true }), ...(cfg.conversationCopies ? { forgetsConversation: true } : {}) }),
      };
    },

    models: true, recover: true,
    ...(cfg.conversationCopies ? { conversation: true } : {}),
  }, async () => (await import("./runtime.ts")).createRuntime(cfg, preset, command, modelChoice));
}
