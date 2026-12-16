/**
 * EPIC-P106 T106.25: Katalog des Projekts durchsuchen (infrastructure-Schicht: Dateisystem).
 * Aus `packages/core/src/modules/skills/skills.ts`.
 */
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { SkillOrAgent } from "@ancientvoid/contracts";
import { parseFrontmatter } from "../domain/frontmatter.ts";
import { maySkillDir, SKILL_DIRS } from "./skill-dirs.ts";

export async function readFrontmatter(filePath: string): Promise<{ name?: string; description?: string; extends?: string[] } | null> {
  try {
    return parseFrontmatter(await readFile(filePath, "utf8"));
  } catch {
    return null;
  }
}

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

/** Ein fehlendes Verzeichnis ist kein Fehler, es gibt dort nur nichts anzubieten. */
async function scanSkills(root: string, layer?: SkillOrAgent["layer"]): Promise<SkillOrAgent[]> {
  const found = new Map<string, SkillOrAgent>();
  for (const dir of SKILL_DIRS) {
    const entries = await readdir(join(root, dir), { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      // `_shared/` has no SKILL.md (helper dir, EPIC-P1.5 §3.5) and drops out here.
      const meta = maySkillDir(entry) ? await readFrontmatter(join(root, dir, entry.name, "SKILL.md")) : null;
      if (!meta) continue;
      const name = meta.name ?? entry.name;
      if (!found.has(name)) found.set(name, withExtends({ kind: "skill", name, description: meta.description ?? "" }, meta, layer));
    }
  }
  return [...found.values()];
}

/**
 * Scans the project's skill directories (`SKILL_DIRS`, each subdirectory with a
 * `SKILL.md`) and `<projectPath>/.claude/agents/` (each `*.md` file).
 * A project without any of them yields an empty list, never an error.
 */
export async function scanProjectSkills(
  projectPath: string,
  options?: { baseRoot?: string },
): Promise<SkillOrAgent[]> {
  const items: SkillOrAgent[] = [];

  items.push(...(await scanSkills(projectPath)));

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
    items.push(...(await scanSkills(baseRoot, "base")));
  }

  return items;
}
