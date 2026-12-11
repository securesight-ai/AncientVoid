/**
 * EPIC-P106 T106.25 — Test-Doppel für die Skill-Kette in den Core-Sessions-Tests.

 * Die echten Helfer wohnen seit dem Umzug in `apps/hub/src/features/skills` (Feature `skills`).
 * `packages/core` darf dieses Feature nicht importieren (Schichtenregeln, ADR-0020), die
 * Sessions-Tests in core prüfen aber ihr Injektionsver halten (ADR-0100: der Ketten-Block kommt
 * genau einmal an) und brauchen deshalb eine eigene, gleichartig arbeitende Implementierung.
 * Das ist bewusst ein Doppel: das Verfahren selbst testen die vier Fälle in
 * `apps/hub/test/features/skills/skill-chain.test.ts`.
 */
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

export interface Chain {
  names: string[];
  block: string;
}

function unquote(value: string): string {
  if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
    return value.slice(1, -1);
  }
  return value;
}
function parseFrontmatter(content: string): { name?: string; description?: string; extends?: string[] } | null {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;
  const block = match[1]!;
  const lines = block.split(/\r?\n/);
  const result: { name?: string; description?: string; extends?: string[] } = {};
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const nameMatch = line.match(/^name:\s*(.*)$/);
    if (nameMatch) result.name = unquote(nameMatch[1]!.trim());
    const extendsMatch = line.match(/^extends:\s*(.*)$/);
    if (extendsMatch) {
      const names = extendsMatch[1]!.split(",").map((part) => unquote(part.trim())).filter((part) => part.length > 0);
      if (names.length > 0) result.extends = names;
    }
    const descMatch = line.match(/^description:\s*(.*)$/);
    if (!descMatch) continue;
    const rest = descMatch[1]!.trim();
    const blockScalar = rest.match(/^([|>])([+-]?)$/);
    if (!blockScalar) {
      result.description = unquote(rest);
      continue;
    }
    // Folded (">") joins continuation lines with spaces; literal ("|")
    // keeps line breaks. Continuation lines are everything indented
    // beneath this key, until a non-indented (or blank-then-dedent) line.
    const folded = blockScalar[1] === ">";
    const continuationLines: string[] = [];
    let j = i + 1;
    while (j < lines.length && (lines[j] === "" || /^\s+\S/.test(lines[j]!))) {
      continuationLines.push(lines[j]!.trim());
      j++;
    }
    result.description = folded ? continuationLines.join(" ").trim() : continuationLines.join("\n").trim();
    i = j - 1;
  }
  return result;
}

const CHAIN_BLOCK_MAX = 12_000;

function bodyAfterFrontmatter(content: string): string {
  const match = content.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  return (match ? content.slice(match[0].length) : content).trim();
}

/** Nearest ancestor of the project that already has a skill catalog. */
async function findSkillCatalogRoot(projectPath: string): Promise<string | undefined> {
  let dir = dirname(resolve(projectPath));
  while (true) {
    try {
      await readdir(join(dir, ".claude", "skills"));
      return dir;
    } catch {
      const parent = dirname(dir);
      if (parent === dir) return undefined;
      dir = parent;
    }
  }
}

async function readSkillMarkdown(root: string, name: string): Promise<string | null> {
  try {
    return await readFile(join(root, ".claude", "skills", name, "SKILL.md"), "utf8");
  } catch {
    return null;
  }
}

/**
 * Loads a skill and its `extends` parents. The project file wins over the
 * catalog. A missing selected skill returns null so the caller can fail
 * loudly. A missing parent stays in the block as `fehlt:` and does not
 * abort the rest of the chain. Cycles are cut.
 */
export async function resolveSkillChain(projectPath: string, skillName: string): Promise<Chain | null> {
  const project = resolve(projectPath);
  const baseRoot = await findSkillCatalogRoot(project);
  const cache = new Map<string, { extends: string[]; body: string | null }>();

  async function readNode(name: string): Promise<{ extends: string[]; body: string | null }> {
    const cached = cache.get(name);
    if (cached) return cached;
    const local = await readSkillMarkdown(project, name);
    const raw = local ?? (baseRoot ? await readSkillMarkdown(baseRoot, name) : null);
    const meta = raw ? parseFrontmatter(raw) : null;
    const node = { extends: meta?.extends ?? [], body: raw ? bodyAfterFrontmatter(raw) : null };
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
  return { names, block };
}
export function withSkillChain(prompt: string, block: string): string {
  if (prompt.startsWith("Skill-Kette:")) return prompt;
  return prompt.length > 0 ? `${block}\n\n---\n${prompt}` : block;
}
