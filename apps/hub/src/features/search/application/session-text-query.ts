import {
  type SearchIndexState,
  type SessionTextHit,
  type TranscriptRole,
} from "@ancientvoid/contracts";
import {
  FTS_TOKEN_SPLIT,
  ftsPhrase,
  isSubsequence,
  rankCandidates,
  rowsToHits,
  scanSnippet,
} from "./fts-query.ts";
import type { TranscriptStore } from "./ports.ts";
import { type SessionTextSearchOptions, type SessionTextSearchResult } from "./session-text-types.ts";

/** FTS-/Scan-Abfragen über den Sessiontext-Index (ohne Datei-I/O). */
export class SessionTextQuery {
  private readonly store: TranscriptStore;
  /** Wird von SessionTextIndex.ensureSchema auf false gesetzt, wenn FTS5 fehlt. */
  useFts: boolean;

  constructor(store: TranscriptStore, useFts: boolean) {
    this.store = store;
    this.useFts = useFts;
  }

  scopeFacets(match: string, opts: SessionTextSearchOptions): { role: TranscriptRole; count: number }[] {
    return this.store.ftsFacets(match, opts);
  }

  /** Wörter des Index, die mit dieser Zeichenfolge beginnen (Index-Scan über die Wortliste). */
  vocabTerms(prefix: string, cap = 2000): string[] {
    return this.store.vocabTerms(prefix, cap);
  }

  /** Wie viele Zeilen passen in diesen Ausdruck? Zählen, nicht seiteweise ziehen. */
  countFts(match: string, opts: SessionTextSearchOptions, roles: readonly TranscriptRole[]): number {
    return this.store.ftsCount(match, opts, roles);
  }

  /** Vorschlag, wenn ein ähnliches Wort **mehr** Fundstellen hat. Obergrenzen sind
   * Absicht: sechs Zählungen pro Suche, drei Vorschläge — die Suche bleibt unter
   * hundert Millisekunden und zählt nicht die halbe Wortliste durch. */
  suggestFor(
    terms: readonly string[],
    opts: SessionTextSearchOptions,
    roles: readonly TranscriptRole[],
    total: number,
  ): { suggest?: { term: string; count: number }[] } {
    if (!this.useFts || !terms.length) return {};
    const seen = new Set<string>();
    const found: { term: string; count: number }[] = [];
    let probes = 0;
    for (const raw of terms) {
      const tokens = raw.toLowerCase().split(FTS_TOKEN_SPLIT).filter((t) => t.length >= 5);
      if (tokens.length !== 1) continue;
      const token = tokens[0] as string;
      let candidates = rankCandidates(token, this.vocabTerms(token.slice(0, 3)));
      if (!candidates.length) candidates = rankCandidates(token, this.vocabTerms(token.slice(0, 2)));
      for (const c of candidates) {
        if (seen.has(c) || probes >= 6) continue;
        seen.add(c);
        probes += 1;
        const phrase = ftsPhrase(c);
        if (!phrase) continue;
        const count = this.countFts(phrase, opts, roles);
        if (count > total) found.push({ term: c, count });
      }
    }
    if (!found.length) return {};
    // Tippfehler-Familien auflösen: „tokde“ und „tokdec“ stecken in „tokdeck“ und
    // haben fast dieselbe Fundstellenzahl — das enthaltende Wort ist das bessere
    // Ziel, nicht das häufigste Rauschen. Der Abstand ist absolut (zwei), weil
    // Präfixzählung kürzere Kandidaten aufbläht: „tokde“ zählt „tokdeck“ mit.
    const keep = found.filter(
      (a) =>
        !found.some(
          (b) =>
            b.term !== a.term &&
            b.count >= a.count - 2 &&
            a.term.length < b.term.length &&
            isSubsequence(a.term, b.term),
        ),
    );
    keep.sort((x, y) => y.count - x.count || (x.term < y.term ? -1 : 1));
    return { suggest: keep.slice(0, 3) };
  }

  /** Verschriebener Begriff → vorhandenes Wort → Suchausdruck. Leer, wenn einer
   * der Begriffe nicht ersetzbar ist; dann bleibt die leere Liste eine leere. */
  typoTier(terms: readonly string[], opts: SessionTextSearchOptions, roles: readonly TranscriptRole[]): { match: string; terms: string[] } | null {
    if (!this.useFts || !terms.length) return null;
    const groups: string[][] = [];
    const used: string[] = [];
    for (const raw of terms) {
      // Punkt und Schrägstrich sind Trenner — berichtigt wird pro Token, sonst
      // vergleicht man „tokdeck.env.key“ mit „tokdeck“ und findet nie etwas.
      const tokens = raw.toLowerCase().split(FTS_TOKEN_SPLIT).filter((t) => t.length >= 5);
      if (!tokens.length) return null; // kurze Wörter raten nicht
      const candidates: string[] = [];
      for (const token of tokens) {
        let found = rankCandidates(token, this.vocabTerms(token.slice(0, 3)));
        if (!found.length) found = rankCandidates(token, this.vocabTerms(token.slice(0, 2)));
        if (!found.length) return null;
        candidates.push(found[0] as string);
        if (tokens.length === 1) used.push(...found);
      }
      if (tokens.length === 1) {
        const phrases = candidates.map(ftsPhrase).filter((m): m is string => m !== null);
        if (!phrases.length) return null;
        groups.push(phrases);
      } else {
        const phrase = ftsPhrase(candidates.join(" "));
        if (!phrase) return null;
        groups.push([phrase]);
        used.push(candidates.join(" "));
      }
    }
    const match = groups.map((g) => (g.length > 1 ? `(${g.join(" OR ")})` : (g[0] as string))).join(" ");
    if (!this.probeFts(match, opts, roles)) return null;
    return { match, terms: used };
  }

  /** Kostet eine Zeile: gibt es überhaupt einen Treffer für diesen Ausdruck?
   * Die Stufenentscheidung braucht keine Snippets und keine Rangliste. */
  probeFts(match: string, opts: SessionTextSearchOptions, roles: readonly TranscriptRole[]): boolean {
    return this.store.ftsProbe(match, opts, roles);
  }

  /** Ein FTS5-Durchlauf: Trefferzeilen, Gesamtzahl, Rollen-Facetten. Die Abfrage
   * (CROSS JOIN, Rollen-Gewichtung im ORDER BY, Facetten ohne Rollenfilter) liegt im Store. */
  runFts(
    match: string,
    opts: SessionTextSearchOptions,
    limit: number,
    offset: number,
    roles: readonly TranscriptRole[],
  ): { hits: SessionTextHit[]; total: number; facets: { role: TranscriptRole; count: number }[] } {
    const { rows, total, perSession, facets } = this.store.ftsRows(match, opts, roles, limit, offset);
    return { hits: rowsToHits(rows, perSession), total, facets };
  }

  /** Teilwort-Stufe (und Rückfall ohne FTS5): alle Begriffe müssen als Teil des
   * Textes vorkommen, Reihenfolge nach Zeit (neueste zuerst). Weniger klug als
   * bm25, aber wahr — die Stufe heißt in der Antwort `teil`, der Indexzustand
   * nennt die Engine (`scan`), wenn gar kein Volltextindex da ist. */
  searchScan(
    opts: SessionTextSearchOptions,
    limit: number,
    offset: number,
    roles: readonly TranscriptRole[],
    index: SearchIndexState,
  ): SessionTextSearchResult {
    const terms = opts
      .q.trim()
      .replace(/^"|"$/g, "")
      .split(/[\s,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (!terms.length) return { hits: [], total: 0, mode: "and", facets: [], index };
    const { rows, total, facets } = this.store.scanRows(terms, opts, roles, limit, offset);
    return {
      hits: rows.map((r) => ({
        sessionId: r.session_id,
        seq: r.seq,
        ts: r.ts,
        role: r.role,
        snippet: scanSnippet(r.text, terms),
        score: 0,
        sessionTitle: r.title,
        project: r.project,
        archived: r.archived === 1,
        sessionHits: r.session_hits,
      })),
      total,
      mode: "teil",
      facets,
      index,
    };
  }
}
