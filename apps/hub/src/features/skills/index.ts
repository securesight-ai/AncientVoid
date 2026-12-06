/**
 * EPIC-P106 T106.25 — Feature `skills` (ADR-0146): Projekt-Katalog, Prompt-Empfehlung,
 * Skill-/Agent-/Workflow-Dateien und die extends-Kette.
 *
 * Früher lag das in `packages/core/src/modules/skills`; die Exporte dort sind weg. Nach außen geht
 * nur die Fabrik (D4: eine Fabrik, ein Parameter): sie nimmt die konfigurierten Projekt-Wurzeln,
 * weil das Verfahren „Katalogwurzel finden + Basis-Skills anlegen" (BUG-0021) Wissen über die
 * Hub-Konfiguration brauchte und bisher in `route-context.ts` stand.
 */
import { resolve, sep } from "node:path";
import type { SkillOrAgent } from "@ancientvoid/contracts";
import type { SkillsApi } from "./application/api.ts";

export type { SkillsApi } from "./application/api.ts";
import { recommendForPrompt } from "./domain/recommend.ts";
import { ensureBaseSkills } from "./infrastructure/base-skills.ts";
import { readProjectArtifact, updateProjectArtifact, writeProjectArtifact } from "./infrastructure/artifacts.ts";
import { resolveSkillChain, withSkillChain } from "./infrastructure/skill-chain.ts";
import { scanProjectSkills } from "./infrastructure/scan.ts";

/** Was `skills` von außen braucht: die konfigurierten Projekt-Wurzeln des Hub. */
export interface SkillsPorts {
  projectRoots: readonly string[];
}

/** Feature-Fabrik: API mit eingespielten Projekt-Wurzeln — eine Fabrik, ein Parameter (D4). */
export function createSkillsFeature(ports: SkillsPorts): SkillsApi {
  /** Die Wurzel, zu der ein Projekt gehört — Basis-Skills wohnen dort, nicht im Unterprojekt. */
  function rootOf(projectPath: string): string | undefined {
    const project = resolve(projectPath);
    return ports.projectRoots
      .map((entry) => resolve(entry))
      .filter((entry) => project === entry || project.startsWith(entry + sep))
      .sort((a, b) => b.length - a.length)[0];
  }

  /** Sucht die Wurzel und legt ihre Basis-Skills an — der Katalog bleibt ohne sie unvollständig. */
  async function catalogRootFor(projectPath: string): Promise<string | undefined> {
    const root = rootOf(projectPath);
    if (root) await ensureBaseSkills(root);
    return root;
  }

  async function skillsFor(projectPath: string): Promise<SkillOrAgent[]> {
    const root = await catalogRootFor(projectPath);
    return scanProjectSkills(projectPath, root && root !== resolve(projectPath) ? { baseRoot: root } : undefined);
  }

  return {
    scanProjectSkills,
    ensureBaseSkills,
    skillsFor,
    catalogRootFor,
    recommendForPrompt,
    readProjectArtifact,
    writeProjectArtifact,
    updateProjectArtifact,
    resolveSkillChain,
    withSkillChain,
  };
}
