/**
 * EPIC-P132: Dateien und Zeiten der Lernorte. Ein einziger `git log` liefert die Commit-Zeiten aller eingecheckten Dateien
 * (AncientVoid: gemessen in EPIC-P132 T132.3); was Git nicht kennt, bekommt die Änderungszeit. Skill-Ordner wie `skills/infrastructure/skill-dirs.ts`
 * (kopiert statt importiert: Features importieren sich nicht gegenseitig).
 */
import { execFile } from "node:child_process";
import { open, readdir, stat } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { promisify } from "node:util";
import type { MemoryFiles } from "../application/ports.ts";

const run = promisify(execFile);
const SKILL_DIRS = [join(".claude", "skills"), join(".agents", "skills")];

async function commitTimes(root: string, rels: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (rels.length === 0) return out;
  try {
    const { stdout } = await run("git", ["-C", root, "log", "--format=@%cI", "--name-only", "--", ...rels], { timeout: 5_000, maxBuffer: 8 * 1024 * 1024 });
    let at = "";
    for (const line of stdout.split("\n")) {
      if (line.startsWith("@")) at = new Date(line.slice(1)).toISOString();
      else if (line && at && !out.has(line)) out.set(line, at);
    }
  } catch {
    // Kein Git oder kein Repo: dann zählen die Änderungszeiten.
  }
  return out;
}

export const memoryFiles: MemoryFiles = {
  list: (dir) => readdir(dir).catch(() => []),
  async read(file, max) {
    const handle = await open(file, "r").catch(() => null);
    if (!handle) return null;
    try {
      const buffer = Buffer.alloc(max * 4);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      return buffer.subarray(0, bytesRead).toString("utf8").slice(0, max);
    } finally {
      await handle.close();
    }
  },
  async times(root, files) {
    const inRepo = files.map((file) => relative(root, file)).filter((rel) => rel !== "" && !rel.startsWith("..") && !rel.startsWith(sep));
    // Ordner statt einzelner Dateien: Git prüft jeden Pfad an jedem Commit (255 Pfade in AncientVoid: ~800 ms, 3 Ordner: ~60 ms).
    const scopes = [...new Set(inRepo.map((rel) => (dirname(rel) === "." ? rel : dirname(rel))))];
    const commits = await commitTimes(root, scopes);
    const out = new Map<string, string>();
    await Promise.all(
      files.map(async (file) => {
        const committed = commits.get(relative(root, file).split(sep).join("/"));
        if (committed) return void out.set(file, committed);
        const info = await stat(file).catch(() => null);
        if (info) out.set(file, info.mtime.toISOString());
      }),
    );
    return out;
  },
  async skills(root) {
    const names = new Set<string>();
    for (const dir of SKILL_DIRS) {
      for (const name of await readdir(join(root, dir)).catch(() => [])) {
        if (await stat(join(root, dir, name, "SKILL.md")).then(() => true, () => false)) names.add(name);
      }
    }
    return [...names].sort();
  },
};
