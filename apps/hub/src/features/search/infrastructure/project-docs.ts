import { join, sep } from "node:path";
import type { ProjectDoc, ProjectDocs, ProjectFile, ProjectMarkdown, SearchDirent, SearchIo } from "../application/ports.ts";

/**
 * Lese-Zugriff auf die Markdown-Dokumente eines Projekts.
 * EPIC-P112 T112.23: Datei-I/O hinter SearchIo; T112.141: implementiert ProjectDocs.
 */

const MAX_VIEWABLE_FILE_BYTES = 1_000_000;
const LOCAL_DOC_MAX_BYTES = 512_000;

/** Verzeichnisse, die niemals Dokumente beisteuern — VCS- und Paket-Innereien
 * sind keine Doku, und node_modules wäre jede Abhängigkeit mal laut. */
const DOC_SKIP_DIRS = new Set([".git", "node_modules"]);

/**
 * Reads a file for the search result's "tap → viewer" flow. `relativePath`
 * is client-supplied (it comes straight out of a SearchResult), so this
 * resolves both the project root AND the requested file through
 * `realpath` and requires the file to genuinely land inside the resolved
 * project directory — the same traversal defense as
 * `@ancientvoid/core`'s `isProjectPathAllowed`, applied one level deeper (a file
 * within an already-allowed project, not the project root itself).
 * Returns `null` for anything outside the project, missing, or too large
 * to hand a mobile client — never throws on attacker input.
 */
export async function readProjectFile(projectPath: string, relativePath: string, io: SearchIo): Promise<ProjectFile | null> {
  let realProject: string;
  let realFile: string;
  try {
    realProject = await io.realpath(projectPath);
    realFile = await io.realpath(join(projectPath, relativePath));
  } catch {
    return null;
  }
  if (realFile !== realProject && !realFile.startsWith(realProject + sep)) return null;
  try {
    const info = await io.stat(realFile);
    if (!info || !info.isFile() || info.size > MAX_VIEWABLE_FILE_BYTES) return null;
    const content = await io.readFileUtf8(realFile);
    return { path: relativePath, content, lineCount: content.split("\n").length };
  } catch {
    return null;
  }
}

async function docTitle(absPath: string, io: SearchIo): Promise<string | null> {
  try {
    const handle = await io.openRead(absPath);
    try {
      const buffer = new Uint8Array(4096);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      for (const line of Buffer.from(buffer.subarray(0, bytesRead)).toString("utf8").split("\n")) {
        const heading = /^#\s+(.+?)\s*$/.exec(line);
        if (heading) return heading[1]!;
      }
      return null;
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}

/**
 * Alle Markdown-Dokumente eines Projekts, strukturiert gelistet — die
 * Dokumentübersicht der Suchansicht (die Liste braucht kein qmd, nur
 * die .md-Dateien die der Index ebenfalls erfasst). Schließt das dataDir
 * aus, wenn es im Projekt liegt (BUG-0014: Worktree-Kopien), und liest pro
 * Datei nur die ersten Zeilen für den Titel.
 */
export async function listProjectDocs(projectPath: string, excludeRelDirs: readonly string[] = [], io: SearchIo): Promise<ProjectDoc[]> {
  const realProject = await io.realpath(projectPath).catch(() => null);
  if (!realProject) return [];
  const excluded = new Set(excludeRelDirs);
  const docs: ProjectDoc[] = [];
  const walk = async (absDir: string, relDir: string): Promise<void> => {
    const entries: SearchDirent[] = await io.readdir(absDir).catch(() => []);
    for (const entry of entries) {
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (DOC_SKIP_DIRS.has(entry.name) || excluded.has(rel)) continue;
        await walk(join(absDir, entry.name), rel);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
        const abs = join(absDir, entry.name);
        const info = await io.stat(abs);
        if (!info || info.size > MAX_VIEWABLE_FILE_BYTES) continue;
        docs.push({ path: rel, title: await docTitle(abs, io), bytes: info.size });
      }
    }
  };
  await walk(realProject, "");
  docs.sort((a, b) => a.path.localeCompare(b.path));
  return docs;
}

/** Markdown-Dateien des Projekts mit Text (bis 512 KB); unlesbare und zu große
 * fallen weg. Reihenfolge wie der Walk — unverändert zum früheren Durchlauf. */
async function* markdowns(projectPath: string, excludeRelDirs: readonly string[] = [], io: SearchIo): AsyncIterable<ProjectMarkdown> {
  const real = await io.realpath(projectPath).catch(() => null);
  if (!real) return;
  const excluded = new Set(excludeRelDirs);
  const walk = async function* (absDir: string, relDir: string): AsyncIterable<ProjectMarkdown> {
    const entries: SearchDirent[] = await io.readdir(absDir).catch(() => []);
    for (const entry of entries) {
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      const abs = join(absDir, entry.name);
      if (entry.isDirectory()) {
        if (DOC_SKIP_DIRS.has(entry.name) || excluded.has(entry.name)) continue;
        yield* walk(abs, rel);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
        const info = await io.stat(abs);
        if (!info || info.size > LOCAL_DOC_MAX_BYTES) continue;
        const content = await io.readFileUtf8(abs).catch(() => null);
        if (content) yield { path: rel, content };
      }
    }
  };
  yield* walk(real, "");
}

/** Bindet den ProjectDocs-Port an ein I/O. */
export function createProjectDocs(io: SearchIo): ProjectDocs {
  return {
    list: (projectPath, excludeRelDirs) => listProjectDocs(projectPath, excludeRelDirs, io),
    read: (projectPath, relativePath) => readProjectFile(projectPath, relativePath, io),
    markdowns: (projectPath, excludeRelDirs) => markdowns(projectPath, excludeRelDirs, io),
  };
}
