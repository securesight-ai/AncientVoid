/**
 * T1.5-8 / BUG-0061: enhance.ts only has a real implementation for these
 * adapters — never offer the button for an adapter it can't enhance for
 * (dummy has no LLM). Fallback when the hub omits per-adapter `enhance`.
 */
const ENHANCE_SUPPORTED_ADAPTERS = new Set(["claude", "codex", "opencode"]);

export function isEnhanceSupported(adapter: string, adapterEnhance?: boolean): boolean {
  return adapterEnhance ?? ENHANCE_SUPPORTED_ADAPTERS.has(adapter);
}

/** Prefix line when applying a recommendation into the prompt text. */
export function recommendationPrefix(kind: "skill" | "agent" | "workflow", name: string): string {
  if (kind === "skill") return `/${name}\n\n`;
  if (kind === "agent") return `Agent: ${name}\n\n`;
  return `Workflow: ${name}\n\n`;
}
