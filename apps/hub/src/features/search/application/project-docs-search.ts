import { LOCAL_DOC_MAX_HITS, queryTerms, rankDocHits, scoreDoc } from "../domain/doc-score.ts";
import type { SearchResult } from "../domain/search-result.ts";
import type { ProjectDocs } from "./ports.ts";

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
export async function searchProjectLocal(
  projectPath: string,
  query: string,
  limit = 8,
  excludeRelDirs: readonly string[] = [],
  docs: ProjectDocs,
): Promise<SearchResult[]> {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  const scored: SearchResult[] = [];
  for await (const doc of docs.markdowns(projectPath, excludeRelDirs)) {
    if (scored.length >= LOCAL_DOC_MAX_HITS) continue;
    const hit = scoreDoc(doc.content, terms, doc.path);
    if (hit) scored.push(hit);
  }
  return rankDocHits(scored, limit);
}
