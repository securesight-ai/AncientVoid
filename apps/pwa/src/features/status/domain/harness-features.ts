import type { ToolGate } from "@ancientvoid/contracts";

/** Felder für Status-Chips (domain-lokal, kein shared/api). */
export interface StatusHarnessFeatures {
  followUp: boolean;
  interrupt: boolean;
  toolGate: ToolGate;
  questions: boolean;
  modelChoice: "start" | "none";
  /** EPIC-P117 (ADR-0155 §2): Modell für genau einen Zug über Neustart; fehlt oder "none" = aus. */
  turnModel?: "none" | "restart";
  skills: boolean;
  agents: boolean;
  images: boolean;
  files: boolean;
  contextFork: boolean;
}

/** Chip-Schlüssel (Texte in i18n.ts). */
export type StatusChipKey =
  | "status.chip_follow_up"
  | "status.chip_interrupt"
  | "status.chip_questions"
  | "status.chip_model"
  | "status.chip_agents"
  | "status.chip_skills"
  | "status.chip_images"
  | "status.chip_files"
  | "status.chip_fork";

export type StatusToolGateKey =
  | "status.tool_gate_native"
  | "status.tool_gate_sandbox"
  | "status.tool_gate_allowlist"
  | "status.tool_gate_bypass"
  | "status.tool_gate_none";

const TOOL_GATE_KEYS: Record<ToolGate, StatusToolGateKey> = {
  native: "status.tool_gate_native",
  sandbox: "status.tool_gate_sandbox",
  allowlist: "status.tool_gate_allowlist",
  bypass: "status.tool_gate_bypass",
  none: "status.tool_gate_none",
};

/** ADR-0018: Tool-Gate → i18n-Schlüssel. */
export function toolGateKey(gate: ToolGate): StatusToolGateKey {
  return TOOL_GATE_KEYS[gate];
}

/** Aktive Harness-Funktionen als Chip-Schlüssel. */
export function featureChipKeys(f: StatusHarnessFeatures): StatusChipKey[] {
  const chips: [boolean, StatusChipKey][] = [
    [f.followUp, "status.chip_follow_up"],
    [f.interrupt, "status.chip_interrupt"],
    [f.questions, "status.chip_questions"],
    [f.modelChoice === "start", "status.chip_model"],
    [f.agents, "status.chip_agents"],
    [f.skills, "status.chip_skills"],
    [f.images, "status.chip_images"],
    [f.files, "status.chip_files"],
    [f.contextFork, "status.chip_fork"],
  ];
  return chips.filter(([on]) => on).map(([, key]) => key);
}
