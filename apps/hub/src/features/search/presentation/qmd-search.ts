import { isAbsolute, relative, resolve } from "node:path";
import { searchIo } from "../application/io-defaults.ts";
import type { SearchIo } from "../application/ports.ts";

/**
 * T3.8 (EPIC-P3 §3 "Sprachsuche") — qmd-Projektindex.
 * EPIC-P112 T112.23: Datei-/Prozess-I/O hinter SearchIo.
 */

export interface SearchResult {
  file: string;
  line: number;
  title: string;
  snippet: string;
  score: number;
}

interface QmdQueryHit {
  file?: unknown;
  line?: unknown;
  title?: unknown;
  snippet?: unknown;
  score?: unknown;
}

let qmdAvailableCache: boolean | undefined;

/**
 * BUG-0127: `ANCIENTVOID_QMD_INDEX` wählt einen eigenen benannten qmd-Index (`~/.cache/qmd/<name>.sqlite`,
 * Modelle bleiben geteilt). Die Tests setzen ihn, damit sie nie in den Live-Index schreiben.
 */
function qmd(args: string[], options?: { cwd?: string; maxBuffer?: number }, io: SearchIo = searchIo()) {
  const index = process.env.ANCIENTVOID_QMD_INDEX;
  return io.execFile("qmd", index ? ["--index", index, ...args] : args, options);
}

/** Cached after the first real check — qmd's own presence doesn't change
 * mid-process. Reset only matters for tests, which construct a fresh
 * process per run anyway. */
export async function isQmdAvailable(io: SearchIo = searchIo()): Promise<boolean> {
  if (qmdAvailableCache !== undefined) return qmdAvailableCache;
  try {
    await io.execFile("qmd", ["--version"]);
    qmdAvailableCache = true;
  } catch {
    qmdAvailableCache = false;
  }
  return qmdAvailableCache;
}

/** Stable, collision-resistant, space-free collection name derived from
 * the real absolute project path — qmd collection names with spaces are
 * real (the user's own "personal brain" collection has one) but harder
 * to pass safely through argv boundaries, so AncientVoid's own collections never
 * use them. */
export function collectionNameFor(projectPath: string, io: SearchIo = searchIo()): string {
  return "ancientvoid-" + io.sha256Hex(projectPath).slice(0, 16);
}

async function collectionExists(name: string, io: SearchIo = searchIo()): Promise<boolean> {
  const { stdout } = await qmd(["collection", "list"], undefined, io);
  return stdout.split("\n").some((line) => line.trim().startsWith(`${name} (qmd://`));
}

/**
 * Real, confirmed limitation (2026-09-18, found while building this, not
 * guessed): `qmd collection add --pattern <glob>` silently IGNORES any
 * custom pattern and always indexes `**\/*.md` — verified against a
 * brand-new, otherwise-empty directory containing one `.py` and one
 * `.md` file (only the `.md` one was ever indexed, regardless of the
 * `--pattern` value passed), and confirmed against the tool's own real
 * SQLite schema: `store_collections.pattern TEXT NOT NULL DEFAULT
 * '**\/*.md'`. `qmd status`'s "AST Chunking… Languages: typescript, tsx,
 * javascript, python, go, rust" line describes a CHUNKING strategy for
 * whatever files already got included, not an inclusion filter — it does
 * not mean those file types get indexed.
 *
 * Consequence, stated plainly: T3.8's "Sprachsuche" searches a project's
 * MARKDOWN documentation (epics, ADRs, README, docs/) with this qmd
 * version, not its source code — "Quick Markdown Search" is genuinely
 * markdown-first. Passing `--pattern` anyway (harmless — qmd ignores it
 * rather than erroring) documents the intent for a future qmd version
 * that honors it, without silently overselling today's real behavior in
 * this file's own doc comment.
 */
const DEFAULT_PATTERN = "**/*.md";

interface IndexStatus {
  qmdAvailable: boolean;
  indexed: boolean;
}

export async function indexStatus(projectPath: string, io: SearchIo = searchIo()): Promise<IndexStatus> {
  const qmdAvailable = await isQmdAvailable(io);
  if (!qmdAvailable) return { qmdAvailable: false, indexed: false };
  return { qmdAvailable: true, indexed: await collectionExists(collectionNameFor(projectPath, io), io) };
}

/** Idempotent. First call for a project creates the qmd collection and
 * embeds it (can take real minutes for a large repo — this is why the
 * search route below reports "indexing" rather than blocking on it, see
 * routes.ts). Every later call is cheap (embed no-ops when every content
 * hash already has a vector, verified live: ~0.5s). */
export async function ensureIndexed(projectPath: string, io: SearchIo = searchIo()): Promise<void> {
  const name = collectionNameFor(projectPath, io);
  if (!(await collectionExists(name, io))) {
    await qmd(["collection", "add", projectPath, "--name", name, "--pattern", DEFAULT_PATTERN], undefined, io);
  }
  await qmd(["embed", "-c", name, "--timeout", "10"], { maxBuffer: 16 * 1024 * 1024 }, io);
}

/** True when `relFile` (already `./`-stripped, forward-slash-separated)
 * lies inside one of `excludeRelDirs` — an exact segment match, so
 * excluding `"data"` correctly leaves a real `data-model.md` alone. */
function isUnderExcludedDir(relFile: string, excludeRelDirs: readonly string[]): boolean {
  return excludeRelDirs.some((dir) => relFile === dir || relFile.startsWith(`${dir}/`));
}

/** BUG-0014: dataDir's path relative to the project, when it's actually
 * nested inside it (the common case that triggers the worktree-duplicate
 * bug — see this file's top doc comment) — undefined (no exclusion)
 * otherwise, never a guess. */
export function relativeDataDir(projectPath: string, dataDir: string): string | undefined {
  const rel = relative(resolve(projectPath), resolve(dataDir));
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) return undefined;
  return rel;
}

/** Real, verified: an explicit `lex:`+`vec:` typed query document takes
 * the hybrid (keyword + semantic) path without qmd's own auto-expansion
 * step (which is what makes plain `qmd query <text>` take 17-30s+ — see
 * this file's doc comment). `--no-rerank` skips the LLM reranker for the
 * same reason.
 *
 * `excludeRelDirs` (BUG-0014): project-relative dirs to drop from qmd's
 * own results — real requirement since qmd has neither an ignore flag
 * nor .gitignore awareness (see top doc comment). Requests more raw hits
 * than `limit` from qmd so filtering some out still leaves a full page. */
export async function searchProject(
  projectPath: string,
  query: string,
  limit = 5,
  excludeRelDirs: readonly string[] = [],
  io: SearchIo = searchIo(),
): Promise<SearchResult[]> {
  const name = collectionNameFor(projectPath, io);
  const doc = `lex: ${query}\nvec: ${query}`;
  const rawLimit = excludeRelDirs.length > 0 ? Math.max(limit * 4, 20) : limit;
  let stdout: string;
  try {
    // Real, verified (qmd --help): `--full-path` renders `./`-prefixed
    // paths "under $PWD", absolute otherwise — cwd MUST be the project
    // directory or every result comes back as an unrelated absolute path.
    ({ stdout } = await qmd(
      ["query", doc, "-c", name, "--format", "json", "-n", String(rawLimit), "--full-path", "--no-rerank"],
      { cwd: projectPath, maxBuffer: 16 * 1024 * 1024 },
      io,
    ));
  } catch (err) {
    // A project that was never indexed (or whose collection was removed
    // between indexStatus() and this call — a real, possible race) fails
    // with "Collection not found", not an empty result set. Treated the
    // same as "nothing found" rather than thrown — callers that already
    // check indexStatus() first (the search route) never hit this in
    // practice, but searchProject() itself should be safe to call directly.
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("Collection not found")) return [];
    throw err;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const results: SearchResult[] = [];
  for (const raw of parsed as QmdQueryHit[]) {
    if (typeof raw.file !== "string" || typeof raw.line !== "number") continue;
    const file = raw.file.startsWith("./") ? raw.file.slice(2) : raw.file;
    if (isUnderExcludedDir(file, excludeRelDirs)) continue;
    results.push({
      file,
      line: raw.line,
      title: typeof raw.title === "string" ? raw.title : raw.file,
      snippet: typeof raw.snippet === "string" ? raw.snippet : "",
      score: typeof raw.score === "number" ? raw.score : 0,
    });
    if (results.length >= limit) break;
  }
  return results;
}

export async function removeIndex(projectPath: string, io: SearchIo = searchIo()): Promise<void> {
  const name = collectionNameFor(projectPath, io);
  if (await collectionExists(name, io)) {
    await qmd(["collection", "remove", name], undefined, io);
  }
}
