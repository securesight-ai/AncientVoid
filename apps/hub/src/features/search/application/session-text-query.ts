import {
  SNIPPET_MARK_CLOSE,
  SNIPPET_MARK_OPEN,
  TranscriptQueryLimits,
  type SearchIndexState,
  type SessionTextHit,
  type TranscriptRole,
} from "@ancientvoid/contracts";
import {
  FTS_TOKEN_SPLIT,
  ftsPhrase,
  isSubsequence,
  likeEscape,
  rankCandidates,
  rowsToHits,
  scanSnippet,
  type FtsRow,
} from "./fts-query.ts";
import { ROLE_BOOST } from "./transcript-text.ts";
import type { SearchDb } from "./ports.ts";
import { ROLES, type SessionTextSearchOptions, type SessionTextSearchResult } from "./session-text-types.ts";

/** FTS-/Scan-Abfragen über den Sessiontext-Index (ohne Datei-I/O). */
export class SessionTextQuery {
  private readonly db: SearchDb;
  /** Wird von SessionTextIndex.ensureSchema auf false gesetzt, wenn FTS5 fehlt. */
  useFts: boolean;

  constructor(db: SearchDb, useFts: boolean) {
    this.db = db;
    this.useFts = useFts;
  }

  where(opts: SessionTextSearchOptions, roles: readonly TranscriptRole[]): { sql: string; params: (string | number)[] } {
    const parts: string[] = [];
    const params: (string | number)[] = [];
    if (roles.length && roles.length < ROLES.length) {
      parts.push(`l.role IN (${roles.map(() => "?").join(",")})`);
      params.push(...roles);
    }
    if (opts.project) {
      parts.push("s.project = ?");
      params.push(opts.project);
    }
    if (opts.projectRoot) {
      const root = opts.projectRoot.replace(/\/+$/, "");
      parts.push("(s.project = ? OR s.project LIKE ? ESCAPE '\\')");
      params.push(root, `${likeEscape(root)}/%`);
    }
    if (opts.sessionId) {
      parts.push("l.session_id = ?");
      params.push(opts.sessionId);
    }
    if (opts.sinceHours && opts.sinceHours > 0) {
      const from = new Date(Date.now() - opts.sinceHours * 3_600_000).toISOString();
      parts.push("l.ts >= ?");
      params.push(from);
    }
    return { sql: parts.length ? ` AND ${parts.join(" AND ")}` : "", params };
  }

  scopeFacets(match: string, opts: SessionTextSearchOptions): { role: TranscriptRole; count: number }[] {
    const scope = this.where(opts, []);
    return (this.db
      .prepare(
        `SELECT l.role AS role, count(*) AS c
         FROM transcript_fts
         CROSS JOIN transcript_lines l ON l.id = transcript_fts.rowid
         LEFT JOIN sessions s ON s.id = l.session_id
         WHERE transcript_fts MATCH ?${scope.sql}
         GROUP BY l.role`,
      )
      .all(match, ...scope.params) as unknown as { role: TranscriptRole; c: number }[]).map((r) => ({ role: r.role, count: r.c }));
  }

  /** Wörter des Index, die mit dieser Zeichenfolge beginnen. Die Wortliste ist
   * nach Begriff sortiert, das Intervall ist ein Index-Scan — kein Durchlauf
   * durch 20 000 Zeilen. */
  vocabTerms(prefix: string, cap = 2000): string[] {
    if (!prefix) return [];
    const upper = prefix.slice(0, -1) + String.fromCharCode(prefix.charCodeAt(prefix.length - 1) + 1);
    return (this.db
      .prepare("SELECT DISTINCT term FROM transcript_vocab WHERE term >= ? AND term < ? LIMIT ?")
      .all(prefix, upper, cap) as unknown as { term: string }[]).map((r) => r.term).filter((t) => typeof t === "string");
  }

  /** Wie viele Zeilen passen in diesen Ausdruck? Zählen, nicht seiteweise ziehen. */
  countFts(match: string, opts: SessionTextSearchOptions, roles: readonly TranscriptRole[]): number {
    const filter = this.where(opts, roles);
    const row = this.db
      .prepare(
        `SELECT count(*) AS c
         FROM transcript_fts
         CROSS JOIN transcript_lines l ON l.id = transcript_fts.rowid
         LEFT JOIN sessions s ON s.id = l.session_id
         WHERE transcript_fts MATCH ?${filter.sql}`,
      )
      .get(match, ...filter.params) as unknown as { c: number } | undefined;
    return row?.c ?? 0;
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
  probeFts(
    match: string,
    opts: SessionTextSearchOptions,
    roles: readonly TranscriptRole[],
  ): boolean {
    const filter = this.where(opts, roles);
    const row = this.db
      .prepare(
        `SELECT 1 AS hit
         FROM transcript_fts
         CROSS JOIN transcript_lines l ON l.id = transcript_fts.rowid
         LEFT JOIN sessions s ON s.id = l.session_id
         WHERE transcript_fts MATCH ?${filter.sql}
         LIMIT 1`,
      )
      .get(match, ...filter.params) as unknown as { hit: number } | undefined;
    return !!row;
  }

  /** Ein FTS5-Durchlauf: Trefferzeilen, Gesamtzahl, Rollen-Facetten.
   *
   * Zwei Dinge sind hier nicht beliebig (beides an dieser SQLite-Version
   * gemessen, nicht erraten):
   *  - `CROSS JOIN` statt `JOIN` — `snippet()` und die `rank`-Spalte von FTS5
   *    sind nur benutzbar, solange die Volltexttabelle im Abfrageplan links
   *    oben steht; sonst stellt SQLite um und wirft „unable to use function
   *    snippet in the requested context“.
   *  - keine Fensterfunktion — dieselbe Grenze. Die Zahl der Funde pro
   *    Sitzung kommt deshalb als eigene GROUP-Abfrage.
   * Die Rollen-Gewichtung sitzt im `ORDER BY` auf der `rank`-Spalte (die
   * standardmäßig bm25 ist: negativ, kleiner = besser). */
  runFts(
    match: string,
    opts: SessionTextSearchOptions,
    limit: number,
    offset: number,
    roles: readonly TranscriptRole[],
  ): { hits: SessionTextHit[]; total: number; facets: { role: TranscriptRole; count: number }[] } {
    const filter = this.where(opts, roles);
    const scope = this.where(opts, []);
    const boost = Object.entries(ROLE_BOOST)
      .map(([role, w]) => `WHEN '${role}' THEN ${w}`)
      .join(" ");
    const body = `FROM transcript_fts
         CROSS JOIN transcript_lines l ON l.id = transcript_fts.rowid
         LEFT JOIN sessions s ON s.id = l.session_id
         WHERE transcript_fts MATCH ?${filter.sql}`;
    const rows = this.db
      .prepare(
        `SELECT l.session_id, l.seq, l.ts, l.role,
                snippet(transcript_fts, 0, ?, ?, '…', ${TranscriptQueryLimits.snippetWords}) AS snippet,
                transcript_fts.rank AS rank,
                s.title AS title, COALESCE(s.project, '') AS project, COALESCE(s.archived, 0) AS archived
         ${body}
         ORDER BY transcript_fts.rank * CASE l.role ${boost} ELSE 1 END ASC, l.ts DESC
         LIMIT ? OFFSET ?`,
      )
      .all(SNIPPET_MARK_OPEN, SNIPPET_MARK_CLOSE, match, ...filter.params, limit, offset) as unknown as FtsRow[];
    const total = (this.db.prepare(`SELECT count(*) AS n ${body}`).get(match, ...filter.params) as unknown as { n: number }).n;
    const perSession = new Map(
      (
        this.db.prepare(`SELECT l.session_id AS id, count(*) AS c ${body} GROUP BY l.session_id`).all(match, ...filter.params) as unknown as { id: string; c: number }[]
      ).map((r) => [r.id, r.c]),
    );
    // Facetten ohne Rollenfilter, aber mit Projekt-/Sitzungsfilter: die Chips
    // zeigen, was es gäbe, auch wenn gerade nur Fragen und Antworten an sind.
    const facets = (
      this.db
        .prepare(
          `SELECT l.role AS role, count(*) AS c
           FROM transcript_fts
           CROSS JOIN transcript_lines l ON l.id = transcript_fts.rowid
           LEFT JOIN sessions s ON s.id = l.session_id
           WHERE transcript_fts MATCH ?${scope.sql}
           GROUP BY l.role`,
        )
        .all(match, ...scope.params) as unknown as { role: TranscriptRole; c: number }[]
    ).map((r) => ({ role: r.role, count: r.c }));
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
    const like = terms.map(() => "lower(l.text) LIKE ? ESCAPE '\\'").join(" AND ");
    const likeParams = terms.map((t) => `%${t.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    const filter = this.where(opts, roles);
    const where = `WHERE ${like}${filter.sql}`;
    const rows = this.db
      .prepare(
        `SELECT l.session_id, l.seq, l.ts, l.role, l.text,
                count(*) OVER (PARTITION BY l.session_id) AS session_hits,
                s.title AS title, COALESCE(s.project,'') AS project, COALESCE(s.archived,0) AS archived
         FROM transcript_lines l
         LEFT JOIN sessions s ON s.id = l.session_id
         ${where}
         ORDER BY l.ts DESC, l.seq DESC
         LIMIT ? OFFSET ?`,
      )
      .all(...likeParams, ...filter.params, limit, offset) as unknown as {
      session_id: string;
      seq: number;
      ts: string;
      role: TranscriptRole;
      text: string;
      session_hits: number;
      title: string | null;
      project: string;
      archived: number;
    }[];
    const total = (this.db.prepare(`SELECT count(*) AS n FROM transcript_lines l LEFT JOIN sessions s ON s.id = l.session_id ${where}`).get(...likeParams, ...filter.params) as unknown as { n: number }).n;
    const scope = this.where(opts, []);
    const facetRows = this.db
      .prepare(
        `SELECT l.role AS role, count(*) AS c
         FROM transcript_lines l LEFT JOIN sessions s ON s.id = l.session_id
         WHERE ${terms.map(() => "lower(l.text) LIKE ? ESCAPE '\\'").join(" AND ")}${scope.sql}
         GROUP BY l.role`,
      )
      .all(...likeParams, ...scope.params) as unknown as { role: TranscriptRole; c: number }[];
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
      facets: facetRows.map((r) => ({ role: r.role, count: r.c })),
      index,
    };
  }
}
