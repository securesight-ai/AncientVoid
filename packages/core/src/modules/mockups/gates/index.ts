import { scan } from "./scan.ts";
import { FINISH_RULES } from "./rules-finish.ts";
import { FLOOR_RULES } from "./rules-floor.ts";
import { REFLEX_RULES } from "./rules-reflex.ts";
import type { Finding, GateOverride, GateRule, GateTier } from "./types.ts";

export type { Finding, GateOverride, GateRule, GateTier, Hit } from "./types.ts";

/** Katalog v1. Die Kennungen sind stabil. */
export const GATE_CATALOG_VERSION = 1;
export const GATE_RULES: readonly GateRule[] = [...FLOOR_RULES, ...REFLEX_RULES, ...FINISH_RULES];

export interface GateConfig {
  screen?: string;
  overrides?: GateOverride[];
}

/**
 * Statische Prüfung eines Entwurfs-Screens. Reine Funktion: gleiche Eingabe → gleiche Befunde.
 * Floor lässt sich nie überstimmen; Reflex nur mit begründetem Eintrag (`overridden`).
 */
export function runGates(html: string, config: GateConfig = {}): Finding[] {
  const s = scan(html);
  const out: Finding[] = [];
  for (const rule of GATE_RULES) {
    for (const hit of rule.check(s)) {
      const f: Finding = { rule: rule.id, tier: rule.tier, title: rule.title, message: hit.message };
      if (hit.at) f.at = hit.at;
      if (config.screen) f.screen = config.screen;
      if (rule.tier === "reflex") {
        const o = (config.overrides ?? []).find((x) => x.rule === rule.id && (!x.screen || x.screen === config.screen) && x.reason.trim());
        if (o) f.overridden = { reason: o.reason };
      }
      out.push(f);
    }
  }
  return out;
}

export interface GateSummary {
  floor: number;
  reflex: number;
  finish: number;
  overridden: number;
  /** Floor sauber → Entwurf trägt die Mindestlatte. */
  floorClean: boolean;
}

export function summarizeFindings(findings: readonly Finding[]): GateSummary {
  const count = (t: GateTier): number => findings.filter((f) => f.tier === t && !f.overridden).length;
  const floor = count("floor");
  return { floor, reflex: count("reflex"), finish: count("finish"), overridden: findings.filter((f) => f.overridden).length, floorClean: floor === 0 };
}
