/**
 * EPIC-P106 T106.25 — Composition-Bindung für `skills` (ADR-0146): das Feature braucht die
 * konfigurierten Projekt-Wurzeln, weil das Verfahren „Katalogwurzel finden + Basis-Skills anlegen"
 * (BUG-0021) Konfigurationswissen brauchte und bisher in `route-context.ts` stand.
 */
import { createSkillsFeature, type SkillsApi } from "../features/skills/index.ts";

export function wireSkills(projectRoots: readonly string[]): SkillsApi {
  return createSkillsFeature({ projectRoots });
}
