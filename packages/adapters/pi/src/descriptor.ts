import { type AdapterDescriptor, type AdapterCapabilities } from "@ancientvoid/contracts";
import { PiConfig } from "./config.ts";

export function capabilities(cfg: PiConfig): AdapterCapabilities {
  const steuern = cfg.mode === "rpc";
  return {
    promptDelivery: steuern ? "live" : "next-turn",
    // BUG-0261: Pi sicherte `midTurnInput: true` zu (ADR-0085) mit der Begruendung
    // „jeder Lenk-Aufruf ist ein eigener Lauf“. Genau dieser eigene Lauf ist ein
    // **zweiter Prozess auf dieselbe native Session** — gemessen 2026-11-23: drei
    // `pi -p --session <dieselbe Datei>` gleichzeitig, die sich im Arbeitsverzeichnis
    // gegenseitig überschrieben. Was ADR-0074 für Claude & Co. verbietet, galt bei
    // Pi nur wegen einer falschen Zusicherung. Im RPC-Modus entfällt der Grund:
    // ein Prozess, die Meldung kommt auf dem Steuerkanal an (`steer`/`prompt`).
    midTurnInput: steuern,
    commands: [{ name: "/compact", description: "Pi-Kontext der aktuellen Session komprimieren", scope: "steer" }],
    reasoning: true,
    tools: true,
    cost: false,
    steer: true,
    usage: false,
    nativeDiscovery: "read-only",
    nativeResume: "native",
    // EPIC-P35 T35.3 (ADR-0036/0041/0044): `pi --session <id|file>` setzt
    // fort; die promptlose Übernahme (start ohne Prompt bleibt idle,
    // ADR-0041-Pfad in start()) macht „Weitermachen“ hub-fähig.
    resume: { argv: ["pi", "--session", "{sessionId}"], ref: "native", hub: true, auto: true },
    ...(cfg.contextWindowTokens !== undefined ? { contextWindowTokens: cfg.contextWindowTokens } : {}),
    features: {
      followUp: true,
      interrupt: true,
      toolGate: "bypass",
      questions: false,
      modelChoice: "start",
      modelSwitch: true,
      // ADR-0158: pi nimmt eine Denkaufwand-Stufe (`--thinking`, `set_thinking_level`).
      effortChoice: true,
      permissionModes: [],
      skills: false,
      agents: false,
      images: false,
      files: false,
      contextFork: false,
    },
  };
}

export function describeAdapter(config?: Readonly<Record<string, unknown>>): AdapterDescriptor {
  const cfg = PiConfig.parse(config ?? {});
  return {
    id: "pi", version: "0.1.0",
    capabilities: () => capabilities(cfg),
    models: true, recover: true,
  };
}
