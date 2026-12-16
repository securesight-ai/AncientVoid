/**
 * EPIC-P106 T106.25: Skill-/Agent-/Workflow-Dateien im Projekt anlegen, lesen, ändern
 * (infrastructure-Schicht: Dateisystem, Hash für Update-Nachweis).
 * Aus `packages/core/src/modules/skills/skills.ts`; Verfahren unverändert.
 */
import type { Dirent } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import type { SkillOrAgent } from "@ancientvoid/contracts";
import type { ProjectArtifact } from "../application/api.ts";
import { parseFrontmatter } from "../domain/frontmatter.ts";
import { readFrontmatter } from "./scan.ts";
import { maySkillDir, readSkillMarkdown, SKILL_DIRS } from "./skill-dirs.ts";

const ARTIFACT_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function artifactRelative(kind: SkillOrAgent["kind"], name: string): string {
  switch (kind) {
    case "skill":
      return join(".claude", "skills", name, "SKILL.md");
    case "agent":
      return join(".claude", "agents", `${name}.md`);
    case "workflow":
      return join(".claude", "workflows", `${name}.md`);
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

/** Writes a new skill, agent, or workflow under the project. Refuses to overwrite. */
export async function writeProjectArtifact(
  projectPath: string,
  item: { kind: SkillOrAgent["kind"]; name: string; draft: string },
): Promise<{ path: string }> {
  if (!ARTIFACT_NAME.test(item.name)) throw new Error("invalid artifact name");
  if (item.draft.length === 0 || item.draft.length > 8000) throw new Error("draft too large");
  const root = resolve(projectPath);
  const relative = artifactRelative(item.kind, item.name);
  const full = resolve(root, relative);
  if (full !== root && !full.startsWith(root + sep)) throw new Error("artifact path escapes the project");
  if (item.kind === "skill" && (await readSkillMarkdown(root, item.name))) throw new Error("artifact already exists");
  await mkdir(dirname(full), { recursive: true });
  try {
    await writeFile(full, item.draft.endsWith("\n") ? item.draft : `${item.draft}\n`, { flag: "wx" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") throw new Error("artifact already exists", { cause: err });
    throw err;
  }
  return { path: relative };
}

function hashOf(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

function dirFor(kind: SkillOrAgent["kind"]): string {
  return kind === "skill" ? "skills" : kind === "agent" ? "agents" : "workflows";
}

/** The file of an entry. Its listed name is the frontmatter `name`, which
 * may differ from the file name — then the directory is searched. */
async function locateArtifact(root: string, kind: SkillOrAgent["kind"], name: string): Promise<string | null> {
  if (!ARTIFACT_NAME.test(name)) throw new Error("invalid artifact name");
  const contained = async (file: string): Promise<string> => {
    const [base, target] = await Promise.all([realpath(root), realpath(file)]);
    if (!target.startsWith(base + sep)) throw new Error("artifact path escapes the project");
    return file;
  };
  const dirs = kind === "skill" ? SKILL_DIRS : [join(".claude", dirFor(kind))];
  for (const dir of dirs) {
    const direct = resolve(root, dir, kind === "skill" ? join(name, "SKILL.md") : `${name}.md`);
    if (await readFile(direct, "utf8").then(() => true, () => false)) return contained(direct);
  }
  for (const dir of dirs) {
    const entries: Dirent[] = await readdir(join(root, dir), { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const file = kind === "skill" ? (maySkillDir(entry) ? join(root, dir, entry.name, "SKILL.md") : null) : entry.isFile() && entry.name.endsWith(".md") ? join(root, dir, entry.name) : null;
      if (!file) continue;
      const meta = await readFrontmatter(file);
      if (meta?.name === name) return contained(file);
    }
  }
  return null;
}

/** EPIC-P68: one skill, agent or workflow file with its content hash. */
export async function readProjectArtifact(root: string, kind: SkillOrAgent["kind"], name: string): Promise<ProjectArtifact | null> {
  const base = resolve(root);
  const file = await locateArtifact(base, kind, name);
  if (!file) return null;
  const content = await readFile(file, "utf8");
  return { path: file.slice(base.length + 1), content, hash: hashOf(content) };
}

/**
 * EPIC-P68: overwrites an existing entry only if it still has the content
 * the person read (`baseHash`) — an agent may have edited it meanwhile; no
 * last-write-wins. The frontmatter name must not change (a rename would
 * orphan every saved selection).
 */
const artifactUpdates = new Map<string, Promise<void>>();

export async function updateProjectArtifact(
  projectPath: string,
  item: { kind: SkillOrAgent["kind"]; name: string; draft: string },
  baseHash: string,
): Promise<{ path: string; hash: string }> {
  const key = `${await realpath(projectPath)}:${item.kind}:${item.name}`;
  const previous = artifactUpdates.get(key) ?? Promise.resolve();
  let release!: () => void;
  const pending = new Promise<void>((done) => { release = done; });
  artifactUpdates.set(key, pending);
  await previous;
  try {
    return await writeArtifactUpdate(projectPath, item, baseHash);
  } finally {
    release();
    if (artifactUpdates.get(key) === pending) artifactUpdates.delete(key);
  }
}

async function writeArtifactUpdate(
  projectPath: string,
  item: { kind: SkillOrAgent["kind"]; name: string; draft: string },
  baseHash: string,
): Promise<{ path: string; hash: string }> {
  if (item.draft.length === 0 || item.draft.length > 8000) throw new Error("draft too large");
  const root = resolve(projectPath);
  const file = await locateArtifact(root, item.kind, item.name);
  if (!file) throw new Error("artifact not found");
  if (!file.startsWith(root + sep)) throw new Error("artifact path escapes the project");
  const current = await readFile(file, "utf8");
  if (hashOf(current) !== baseHash) throw new Error("artifact changed");
  const before = parseFrontmatter(current)?.name;
  const after = parseFrontmatter(item.draft)?.name;
  if (before && after !== before) throw new Error("artifact name mismatch");
  const content = item.draft.endsWith("\n") ? item.draft : `${item.draft}\n`;
  const tmp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmp, content, { flag: "wx" });
    // Recheck after preparing the file: editors outside the Hub do not share its queue.
    if (hashOf(await readFile(file, "utf8")) !== baseHash) throw new Error("artifact changed");
    await rename(tmp, file);
  } finally {
    await rm(tmp, { force: true });
  }
  return { path: file.slice(root.length + 1), hash: hashOf(content) };
}
