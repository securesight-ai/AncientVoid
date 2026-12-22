import type { PromptRecommendation, SkillOrAgent } from "@ancientvoid/contracts";

/**
 * EPIC-P68 (ADR-0089 §4): Richter-Urteil des lokalen Modells über die
 * Skill-Empfehlung — reine Regeln (EPIC-P112 T112.140): Auszug und Prüfung
 * der Modellantwort, Verschmelzung mit der Heuristik.
 */
export interface SkillVerdict {
  action: "none" | "use" | "update" | "create";
  name?: string;
  reason?: string;
}

/** Die ersten 80 Katalogeinträge, eine Zeile je Eintrag — der Kontext des Richters. */
export function catalogLines(items: readonly SkillOrAgent[]): string {
  return items
    .slice(0, 80)
    .map((item) => `- ${item.kind} ${item.name}${item.layer === "base" ? " (base)" : ""}: ${item.description.replace(/\s+/g, " ").slice(0, 160)}`)
    .join("\n");
}

/**
 * JSON-Auszug der Modellantwort; nur die vier Aktionen, und `use`/`update`
 * nur mit einem Namen, der im Katalog steht. Alles andere → null.
 */
export function parseVerdict(text: string, items: readonly SkillOrAgent[]): SkillVerdict | null {
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (!json) return null;
  let raw: { action?: unknown; name?: unknown; reason?: unknown };
  try {
    raw = JSON.parse(json) as typeof raw;
  } catch {
    return null;
  }
  const action = raw.action;
  if (action !== "none" && action !== "use" && action !== "update" && action !== "create") return null;
  const reason = typeof raw.reason === "string" ? raw.reason.slice(0, 160) : undefined;
  if (action === "use" || action === "update") {
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    if (!items.some((item) => item.name === name)) return null;
    return { action, name, ...(reason ? { reason } : {}) };
  }
  return { action, ...(reason ? { reason } : {}) };
}

/**
 * Merges the verdict with the heuristic. The model may narrow (`none`) or
 * point at a catalog entry; it may not make up a new file — `create` only
 * stands when the heuristic also found an explicit request.
 */
export function applyVerdict(
  verdict: SkillVerdict | null,
  heuristic: PromptRecommendation | null,
  items: readonly SkillOrAgent[],
): PromptRecommendation | null {
  if (!verdict) return heuristic;
  if (verdict.action === "none") return null;
  if (verdict.action === "create") return heuristic;
  const item = items.find((entry) => entry.name === verdict.name)!;
  const base = item.layer === "base";
  return {
    mode: verdict.action === "update" && !base ? "update" : "match",
    kind: item.kind,
    name: item.name,
    description: item.description,
    reason: `Lokales Modell: ${verdict.reason ?? (verdict.action === "update" ? "passt, braucht Anpassung" : "passt")}`,
    draft: null,
    ...(base ? { layer: "base" as const } : {}),
  };
}
