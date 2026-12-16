/**
 * EPIC-P114 T114.7: wo ein Projekt seine Skills ablegt. Claude liest
 * `.claude/skills`, Codex, OpenCode und Pi lesen `.agents/skills`; oft ist das
 * eine ein Link auf das andere. Das erste Verzeichnis gewinnt bei gleichem Namen.
 */
import type { Dirent } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const CLAUDE_SKILLS = join(".claude", "skills");
export const SKILL_DIRS = [CLAUDE_SKILLS, join(".agents", "skills")] as const;

/** Auch ein einzelner Skill darf ein Link sein; ob es einer ist, zeigt erst die SKILL.md. */
export const maySkillDir = (entry: Dirent): boolean => entry.isDirectory() || entry.isSymbolicLink();

export async function hasSkillCatalog(root: string): Promise<boolean> {
  for (const dir of SKILL_DIRS) {
    if (await readdir(join(root, dir)).then(() => true, () => false)) return true;
  }
  return false;
}

/** `agentsOnly`: Claude findet diesen Skill nicht selbst. */
export async function readSkillMarkdown(root: string, name: string): Promise<{ raw: string; agentsOnly: boolean } | null> {
  for (const dir of SKILL_DIRS) {
    const raw = await readFile(join(root, dir, name, "SKILL.md"), "utf8").catch(() => null);
    if (raw !== null) return { raw, agentsOnly: dir !== CLAUDE_SKILLS };
  }
  return null;
}
