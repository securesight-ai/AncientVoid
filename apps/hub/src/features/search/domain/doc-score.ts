import { SNIPPET_MARK_CLOSE, SNIPPET_MARK_OPEN } from "@ancientvoid/contracts";
import type { SearchResult } from "./search-result.ts";

/** Obergrenze gewerteter Treffer des lokalen Durchlaufs. */
export const LOCAL_DOC_MAX_HITS = 200;
const HEAD_BONUS = 2;
const HEAD_BYTES = 4000;

/** Wörter einer Anfrage, wie die Session-Suche sie schneidet: Kleinbuchstaben,
 * keine FTS-Syntax, keine Ein-Zeichen-Restchen. */
export function queryTerms(q: string): string[] {
  return q
    .toLowerCase()
    .split(/[\s,;]+/)
    .map((t) => t.replace(/[^\p{L}\p{N}'_-]/gu, ""))
    .filter((t) => t.length > 1);
}

export function docTitleOf(content: string): string | null {
  const heading = /^#\s+(.+?)\s*$/m.exec(content);
  return heading ? heading[1]! : null;
}

/** Fenster um den ersten Fund, jeder Fund markiert — dasselbe Markerpaar wie
 * die Session-Suche, die PWA unterscheidet nicht zwischen qmd und Lokal. */
function docSnippet(content: string, at: number, terms: readonly string[]): string {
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

/** Wertet ein Dokument: null, wenn nicht jeder Begriff trifft. Häufigkeit plus Bonus
 * für Begriffe im Kopf („volltreffer vor streifschüssen“). */
export function scoreDoc(content: string, terms: readonly string[], rel: string): SearchResult | null {
  const lower = content.toLowerCase();
  let score = 0;
  let first = -1;
  for (const term of terms) {
    const at = lower.indexOf(term);
    if (at < 0) return null;
    score += countOccurrences(lower, term);
    if (first < 0 || at < first) first = at;
  }
  const head = content.slice(0, HEAD_BYTES).toLowerCase();
  for (const term of terms) if (head.includes(term)) score += HEAD_BONUS;
  return {
    file: rel,
    line: content.slice(0, first).split("\n").length,
    title: docTitleOf(content) ?? rel,
    snippet: docSnippet(content, first, terms),
    score,
  };
}

/** Häufigkeit zuerst, dann Pfadname als stabiles Tie-Break. */
export function rankDocHits(scored: SearchResult[], limit: number): SearchResult[] {
  scored.sort((a, b) => b.score - a.score || a.file.localeCompare(b.file));
  return scored.slice(0, limit);
}
