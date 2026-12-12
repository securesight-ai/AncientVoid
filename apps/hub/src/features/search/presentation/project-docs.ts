import { join, sep } from "node:path";
import { SNIPPET_MARK_CLOSE, SNIPPET_MARK_OPEN } from "@ancientvoid/contracts";
import { searchIo } from "../application/io-defaults.ts";
import type { SearchDirent, SearchIo } from "../application/ports.ts";
import type { SearchResult } from "./qmd-search.ts";

/**
 * Lokale Markdown-Dokumentliste und -suche ohne qmd.
 * EPIC-P112 T112.23: Datei-I/O hinter SearchIo.
 */

const MAX_VIEWABLE_FILE_BYTES = 1_000_000;

interface ProjectFile {
  path: string;
  content: string;
  lineCount: number;
}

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
export async function readProjectFile(
  projectPath: string,
  relativePath: string,
  io: SearchIo = searchIo(),
): Promise<ProjectFile | null> {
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

interface ProjectDoc {
  path: string;
  /** Erste `# `-Überschrift der Datei — ehrlich null, wenn keine existiert. */
  title: string | null;
  bytes: number;
}

/** Verzeichnisse, die niemals Dokumente beisteuern — VCS- und Paket-Innereien
 * sind keine Doku, und node_modules wäre jede Abhängigkeit mal laut. */
const DOC_SKIP_DIRS = new Set([".git", "node_modules"]);

/**
 * Alle Markdown-Dokumente eines Projekts, strukturiert gelistet — die
 * Dokumentübersicht der Suchansicht (die Liste braucht kein qmd, nur
 * die .md-Dateien die der Index ebenfalls erfasst). Schließt das dataDir
 * aus, wenn es im Projekt liegt (BUG-0014: Worktree-Kopien), und liest pro
 * Datei nur die ersten Zeilen für den Titel.
 */
export async function listProjectDocs(
  projectPath: string,
  excludeRelDirs: readonly string[] = [],
  io: SearchIo = searchIo(),
): Promise<ProjectDoc[]> {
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
 * Suche ohne qmd: lokaler Markdown-Durchlauf.
 *
 * T3.8 hängt an der `qmd`-CLI — und auf einem Rechner ohne sie war die
 * Suchansicht bisher tot (501). Das ist ein Zustand, kein Suchraum: die
 * Dokumente liegen lesbar im Projekt. Der Durchlauf ist bewusst einfacher als
 * qmd (Worthäufigkeit statt Hybrid-Ranking, kein Vektor), aber er liefert
 * echte Fundstellen — und die Antwort sagt mit `engine:"local"`, dass er
 * gemeint ist.
 */
const LOCAL_DOC_MAX_BYTES = 512_000;
const LOCAL_DOC_MAX_HITS = 200;

/** Wörter einer Anfrage, wie die Session-Suche sie schneidet: Kleinbuchstaben,
 * keine FTS-Syntax, keine Ein-Zeichen-Restchen. */
export function queryTerms(q: string): string[] {
  return q
    .toLowerCase()
    .split(/[\s,;]+/)
    .map((t) => t.replace(/[^\p{L}\p{N}'_-]/gu, ""))
    .filter((t) => t.length > 1);
}

/** Fenster um den ersten Fund, jeder Fund markiert — dasselbe Markerpaar wie
 * die Session-Suche, die PWA unterscheidet nicht zwischen qmd und Lokal. */
function docSnippet(content: string, at: number, terms: string[]): string {
  const start = Math.max(0, at - 160);
  const end = Math.min(content.length, at + 380);
  const window = content.slice(start, end);
  const lower = window.toLowerCase();
  let out = "";
  let cursor = 0;
  const found: { at: number; len: number }[] = [];
  for (const term of terms) {
    for (let at = lower.indexOf(term); at >= 0; at = lower.indexOf(term, at + term.length)) found.push({ at, len: term.length });
  }
  found.sort((a, b) => a.at - b.at);
  for (const f of found) {
    if (f.at < cursor) continue;
    out += window.slice(cursor, f.at) + SNIPPET_MARK_OPEN + window.slice(f.at, f.at + f.len) + SNIPPET_MARK_CLOSE;
    cursor = f.at + f.len;
  }
  out += window.slice(cursor);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < content.length ? "…" : "";
  return (prefix + out.replace(/\s+/g, " ").trim() + suffix).slice(0, 700);
}

/** Zählfunktion ohne Regex-Magie: wie oft ein Begriff vorkommt (Kappung gegen
 * ein Dokument, das den Suchbegriff tausendfach wiederholt). */
function countOccurrences(lowerText: string, term: string): number {
  let n = 0;
  for (let at = lowerText.indexOf(term); at >= 0; at = lowerText.indexOf(term, at + term.length)) {
    n += 1;
    if (n >= 25) break;
  }
  return n;
}

/** Markdown-Durchlauf für Projekte ohne qmd. Reihenfolge: Dokumente, in denen
 * alle Begriffe stecken, dann Häufigkeit, dann Kürze — „volltreffer vor
 * streifschüssen“, weil eine Liste mit einem Treffer pro Datei niemandem hilft. */
export async function searchProjectLocal(
  projectPath: string,
  query: string,
  limit = 8,
  excludeRelDirs: readonly string[] = [],
  io: SearchIo = searchIo(),
): Promise<SearchResult[]> {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  const real = await io.realpath(projectPath).catch(() => null);
  if (!real) return [];
  const excluded = new Set(excludeRelDirs);
  const scored: SearchResult[] = [];

  const walk = async (absDir: string, relDir: string): Promise<void> => {
    const entries: SearchDirent[] = await io.readdir(absDir).catch(() => []);
    for (const entry of entries) {
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      const abs = join(absDir, entry.name);
      if (entry.isDirectory()) {
        if (DOC_SKIP_DIRS.has(entry.name) || excluded.has(entry.name)) continue;
        await walk(abs, rel);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
        await examine(abs, rel);
      }
    }
  };

  const examine = async (abs: string, rel: string): Promise<void> => {
    if (scored.length >= LOCAL_DOC_MAX_HITS) return;
    const info = await io.stat(abs);
    if (!info || info.size > LOCAL_DOC_MAX_BYTES) return;
    const content = await io.readFileUtf8(abs).catch(() => null);
    if (!content) return;
    const lower = content.toLowerCase();
    let score = 0;
    let first = -1;
    for (const term of terms) {
      const at = lower.indexOf(term);
      if (at < 0) {
        score = 0;
        break;
      }
      const n = countOccurrences(lower, term);
      score += n;
      if (first < 0 || at < first) first = at;
    }
    if (score <= 0) return;
    // Ein Dokument, in dem alle Begriffe dicht beieinander stehen, ist ein
    // Volltreffer: ein Bonus für den kleinsten Abstand zwischen den Begriffen.
    const head = content.slice(0, 4000).toLowerCase();
    for (const term of terms) if (head.includes(term)) score += 2;
    scored.push({
      file: rel,
      line: content.slice(0, first).split("\n").length,
      title: docTitleOf(content) ?? rel,
      snippet: docSnippet(content, first, terms),
      score,
    });
  };

  await walk(real, "");
  scored.sort((a, b) => b.score - a.score || a.file.localeCompare(b.file));
  return scored.slice(0, limit);
}

function docTitleOf(content: string): string | null {
  const heading = /^#\s+(.+?)\s*$/m.exec(content);
  return heading ? heading[1]! : null;
}
