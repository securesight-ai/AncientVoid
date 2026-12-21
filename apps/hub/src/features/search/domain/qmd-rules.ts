import type { SearchResult } from "./search-result.ts";

/** True when `relFile` (already `./`-stripped, forward-slash-separated)
 * lies inside one of `excludeRelDirs` — an exact segment match, so
 * excluding `"data"` correctly leaves a real `data-model.md` alone. */
export function isUnderExcludedDir(relFile: string, excludeRelDirs: readonly string[]): boolean {
  return excludeRelDirs.some((dir) => relFile === dir || relFile.startsWith(`${dir}/`));
}

/** Requests more raw hits than `limit` from qmd so filtering some out still leaves a full page. */
export function rawHitLimit(limit: number, excludeRelDirs: readonly string[]): number {
  return excludeRelDirs.length > 0 ? Math.max(limit * 4, 20) : limit;
}

interface QmdQueryHit {
  file?: unknown;
  line?: unknown;
  title?: unknown;
  snippet?: unknown;
  score?: unknown;
}

/** qmd's JSON hits → SearchResults; drops malformed rows and excluded dirs, stops at `limit`. */
export function toSearchResults(parsed: unknown, excludeRelDirs: readonly string[], limit: number): SearchResult[] {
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
