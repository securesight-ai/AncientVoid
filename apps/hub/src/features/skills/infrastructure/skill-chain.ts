/**
 * EPIC-P106 T106.25: Kette von Skills auflösen und als Prompt-Block anhängen
 * (infrastructure-Schicht: Dateisystem-Lesezugriff auf SKILL.md).
 * Aus `packages/core/src/modules/skills/skills.ts`; Verfahren unverändert.
 */
import { dirname, resolve } from "node:path";
import { parseFrontmatter } from "../domain/frontmatter.ts";
import type { ResolvedSkillChain } from "../application/api.ts";
import { hasSkillCatalog, readSkillMarkdown } from "./skill-dirs.ts";

const CHAIN_BLOCK_MAX = 12_000;

function bodyAfterFrontmatter(content: string): string {
  const match = content.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  return (match ? content.slice(match[0].length) : content).trim();
}

interface SkillNode {
  extends: string[];
  body: string | null;
  agentsOnly: boolean;
}

/** Nearest ancestor of the project that already has a skill catalog. */
async function findSkillCatalogRoot(projectPath: string): Promise<string | undefined> {
  let dir = dirname(resolve(projectPath));
  while (true) {
    if (await hasSkillCatalog(dir)) return dir;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/**
 * Loads a skill and its `extends` parents. The project file wins over the
 * catalog. A missing selected skill returns null so the caller can fail
 * loudly. A missing parent stays in the block as `fehlt:` and does not
 * abort the rest of the chain. Cycles are cut.
 */
export async function resolveSkillChain(projectPath: string, skillName: string): Promise<ResolvedSkillChain | null> {
  const project = resolve(projectPath);
  const baseRoot = await findSkillCatalogRoot(project);
  const cache = new Map<string, SkillNode>();

  async function readNode(name: string): Promise<SkillNode> {
    const cached = cache.get(name);
    if (cached) return cached;
    const found = (await readSkillMarkdown(project, name)) ?? (baseRoot ? await readSkillMarkdown(baseRoot, name) : null);
    const raw = found?.raw ?? null;
    const meta = raw ? parseFrontmatter(raw) : null;
    const node = { extends: meta?.extends ?? [], body: raw ? bodyAfterFrontmatter(raw) : null, agentsOnly: found?.agentsOnly === true };
    cache.set(name, node);
    return node;
  }

  const names: string[] = [];
  const sections: string[] = [];
  const missing: string[] = [];
  const placed = new Set<string>();

  async function visit(name: string, stack: string[]): Promise<void> {
    if (placed.has(name) || stack.includes(name)) return;
    const node = await readNode(name);
    const next = [...stack, name];
    for (const parent of node.extends) await visit(parent, next);
    if (placed.has(name)) return;
    placed.add(name);
    if (node.body === null) {
      missing.push(name);
      return;
    }
    names.push(name);
    sections.push(`### ${name}\n${node.body}`);
  }

  await visit(skillName, []);
  if (!names.includes(skillName)) return null;

  const gap = missing.length > 0 ? `\nfehlt: ${missing.join(", ")}` : "";
  let block = `Skill-Kette: ${names.join(" → ")}${gap}\n\n${sections.join("\n\n")}`;
  if (block.length > CHAIN_BLOCK_MAX) block = `${block.slice(0, CHAIN_BLOCK_MAX)}\n\n[Skill-Kette gekürzt]`;
  return { names, block, ...(cache.get(skillName)?.agentsOnly ? { agentsOnly: true } : {}) };
}

export function withSkillChain(prompt: string, block: string): string {
  if (prompt.startsWith("Skill-Kette:")) return prompt;
  return prompt.length > 0 ? `${block}\n\n---\n${prompt}` : block;
}
