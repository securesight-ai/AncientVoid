/**
 * EPIC-P106 T106.25: Katalog des Projekts durchsuchen (infrastructure-Schicht: Dateisystem).
 * Aus `packages/core/src/modules/skills/skills.ts`.
 */
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { SkillOrAgent } from "@ancientvoid/contracts";
import { parseFrontmatter } from "../domain/frontmatter.ts";

export async function readFrontmatter(filePath: string): Promise<{ name?: string; description?: string; extends?: string[] } | null> {
  try {
    return parseFrontmatter(await readFile(filePath, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Scans `<projectPath>/.claude/skills/` (each subdirectory with a
 * `SKILL.md`) and `<projectPath>/.claude/agents/` (each `*.md` file).
 * A project with no `.claude/` at all yields an empty list, never an
 * error — matches this project's own "no .claude, no skills" reality for
 * most target repos, not a misconfiguration.
 */
function withExtends(
  item: { kind: SkillOrAgent["kind"]; name: string; description: string },
  meta: { extends?: string[] },
  layer?: SkillOrAgent["layer"],
): SkillOrAgent {
  return {
    ...item,
    ...(meta.extends && meta.extends.length > 0 ? { extends: meta.extends } : {}),
    ...(layer === "base" ? { layer } : {}),
  };
}

export async function scanProjectSkills(
  projectPath: string,
  options?: { baseRoot?: string },
): Promise<SkillOrAgent[]> {
  const items: SkillOrAgent[] = [];

  try {
    const skillsDir = join(projectPath, ".claude", "skills");
    const entries = await readdir(skillsDir, { withFileTypes: true });
    for (const entry of entries) {
      // Real, observed exceptions (EPIC-P1.5 §3.5): `_shared/` has no
      // SKILL.md (helper dir, not a skill); `README.md` and
      // `skill-template.md` are loose files, not directories — the
      // isDirectory() check alone already excludes those two, and the
      // missing-SKILL.md check below excludes `_shared/` without a
      // special case.
      if (!entry.isDirectory()) continue;
      const meta = await readFrontmatter(join(skillsDir, entry.name, "SKILL.md"));
      if (!meta) continue;
      items.push(withExtends({ kind: "skill", name: meta.name ?? entry.name, description: meta.description ?? "" }, meta));
    }
  } catch {
    // no .claude/skills directory — not an error, just nothing to offer.
  }

  try {
    const agentsDir = join(projectPath, ".claude", "agents");
    const entries = await readdir(agentsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
      const meta = await readFrontmatter(join(agentsDir, entry.name));
      if (!meta) continue;
      items.push({ kind: "agent", name: meta.name ?? entry.name.replace(/\.md$/, ""), description: meta.description ?? "" });
    }
  } catch {
    // no .claude/agents directory — not an error.
  }

  try {
    const workflowsDir = join(projectPath, ".claude", "workflows");
    const entries = await readdir(workflowsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
      const meta = await readFrontmatter(join(workflowsDir, entry.name));
      if (!meta) continue;
      items.push({
        kind: "workflow",
        name: meta.name ?? entry.name.replace(/\.md$/, ""),
        description: meta.description ?? "",
      });
    }
  } catch {
    // no .claude/workflows directory — not an error.
  }

  const baseRoot = options?.baseRoot;
  if (baseRoot && resolve(baseRoot) !== resolve(projectPath)) {
    try {
      const skillsDir = join(baseRoot, ".claude", "skills");
      const entries = await readdir(skillsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const meta = await readFrontmatter(join(skillsDir, entry.name, "SKILL.md"));
        if (!meta) continue;
        items.push(
          withExtends(
            { kind: "skill", name: meta.name ?? entry.name, description: meta.description ?? "" },
            meta,
            "base",
          ),
        );
      }
    } catch {
      // no base catalog yet
    }
  }

  return items;
}
