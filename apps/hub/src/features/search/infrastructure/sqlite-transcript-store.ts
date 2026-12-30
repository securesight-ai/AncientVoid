import { SNIPPET_MARK_CLOSE, SNIPPET_MARK_OPEN, TranscriptQueryLimits, type TranscriptRole } from "@ancientvoid/contracts";
import { likeEscape, type FtsRow } from "../application/fts-query.ts";
import type { ConversationLine, ConversationStore, ScanRow, SearchDb, TranscriptStore } from "../application/ports.ts";
import { ROLES, type SessionTextSearchOptions } from "../application/session-text-types.ts";
import { ROLE_BOOST } from "../application/transcript-text.ts";

type Params = (string | number)[];

/** WHERE-Anhang über Rollen, Projekt, Sitzung und Zeitraum (`l` = Zeilen, `s` = Sessions). */
function scopeOf(opts: SessionTextSearchOptions, roles: readonly TranscriptRole[]): { sql: string; params: Params } {
  const parts: string[] = [];
  const params: Params = [];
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
    parts.push("l.ts >= ?");
    params.push(new Date(Date.now() - opts.sinceHours * 3_600_000).toISOString());
  }
  return { sql: parts.length ? ` AND ${parts.join(" AND ")}` : "", params };
}

const FTS_SCHEMA = `
  CREATE VIRTUAL TABLE IF NOT EXISTS transcript_fts USING fts5(
    text,
    content='transcript_lines',
    content_rowid='id',
    tokenize='unicode61 remove_diacritics 2'
  );
  CREATE TRIGGER IF NOT EXISTS transcript_lines_ai AFTER INSERT ON transcript_lines BEGIN
    INSERT INTO transcript_fts(rowid, text) VALUES (new.id, new.text);
  END;
  CREATE TRIGGER IF NOT EXISTS transcript_lines_ad AFTER DELETE ON transcript_lines BEGIN
    INSERT INTO transcript_fts(transcript_fts, rowid, text) VALUES ('delete', old.id, old.text);
  END;
  -- Wortliste des Index: nötig, um einen verschriebenen Begriff gegen die vorhandenen
  -- Wörter zu halten („tokdek“ -> „tokdeck“). Sie wird vom Index gepflegt.
  CREATE VIRTUAL TABLE IF NOT EXISTS transcript_vocab USING fts5vocab(
    transcript_fts,
    instance
  );
`;

const FROM_FTS = `FROM transcript_fts
         CROSS JOIN transcript_lines l ON l.id = transcript_fts.rowid
         LEFT JOIN sessions s ON s.id = l.session_id`;

export function createSqliteTranscriptStore(db: SearchDb): TranscriptStore {
  const facets = (match: string, scope: { sql: string; params: Params }): { role: TranscriptRole; count: number }[] =>
    (db.prepare(`SELECT l.role AS role, count(*) AS c ${FROM_FTS} WHERE transcript_fts MATCH ?${scope.sql} GROUP BY l.role`).all(match, ...scope.params) as { role: TranscriptRole; c: number }[]).map((r) => ({ role: r.role, count: r.c }));
  return {
    probeSchema() {
      db.prepare("SELECT 1 FROM transcript_lines LIMIT 1").get();
    },
    ensureFts() {
      try {
        db.exec(FTS_SCHEMA);
        return true;
      } catch {
        return false;
      }
    },
    stateRows() {
      return db.prepare("SELECT session_id, byte_offset, size, mtime_ms FROM transcript_state").all() as ReturnType<TranscriptStore["stateRows"]>;
    },
    dropSession(sessionId) {
      db.prepare("DELETE FROM transcript_lines WHERE session_id = ?").run(sessionId);
      db.prepare("DELETE FROM transcript_state WHERE session_id = ?").run(sessionId);
    },
    touchState(sessionId, offset, size, mtimeMs, indexedAt) {
      db.prepare("INSERT INTO transcript_state (session_id, byte_offset, size, mtime_ms, indexed_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(session_id) DO UPDATE SET size = excluded.size, mtime_ms = excluded.mtime_ms")
        .run(sessionId, offset, size, mtimeMs, indexedAt);
    },
    appendLines(sessionId, lines, offset, size, mtimeMs, indexedAt) {
      db.exec("BEGIN");
      try {
        const ins = db.prepare("INSERT INTO transcript_lines (session_id, seq, ts, role, text) VALUES (?, ?, ?, ?, ?)");
        for (const r of lines) ins.run(sessionId, r.seq, r.ts, r.role, r.text);
        db.prepare(
          `INSERT INTO transcript_state (session_id, byte_offset, size, mtime_ms, events, indexed_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(session_id) DO UPDATE SET byte_offset = excluded.byte_offset, size = excluded.size,
             mtime_ms = excluded.mtime_ms, events = transcript_state.events + excluded.events, indexed_at = excluded.indexed_at`,
        ).run(sessionId, offset, size, mtimeMs, lines.length, indexedAt);
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    counts() {
      const rows = db.prepare("SELECT COUNT(*) AS lines, COUNT(DISTINCT session_id) AS sessions FROM transcript_lines").all() as { lines: number; sessions: number }[];
      const at = db.prepare("SELECT MAX(indexed_at) AS at FROM transcript_state").all() as { at: string | null }[];
      return { lines: rows[0]?.lines ?? 0, sessions: rows[0]?.sessions ?? 0, indexedAt: at[0]?.at ?? null };
    },
    ftsFacets: (match, opts) => facets(match, scopeOf(opts, [])),
    vocabTerms(prefix, cap) {
      if (!prefix) return [];
      const upper = prefix.slice(0, -1) + String.fromCharCode(prefix.charCodeAt(prefix.length - 1) + 1);
      return (db.prepare("SELECT DISTINCT term FROM transcript_vocab WHERE term >= ? AND term < ? LIMIT ?").all(prefix, upper, cap) as { term: string }[]).map((r) => r.term).filter((t) => typeof t === "string");
    },
    ftsCount(match, opts, roles) {
      const f = scopeOf(opts, roles);
      const row = db.prepare(`SELECT count(*) AS c ${FROM_FTS} WHERE transcript_fts MATCH ?${f.sql}`).get(match, ...f.params) as { c: number } | undefined;
      return row?.c ?? 0;
    },
    ftsProbe(match, opts, roles) {
      const f = scopeOf(opts, roles);
      return !!db.prepare(`SELECT 1 AS hit ${FROM_FTS} WHERE transcript_fts MATCH ?${f.sql} LIMIT 1`).get(match, ...f.params);
    },
    ftsRows(match, opts, roles, limit, offset) {
      // `CROSS JOIN` statt `JOIN`: snippet() und rank sind nur benutzbar, solange die
      // Volltexttabelle im Abfrageplan links oben steht (an dieser SQLite-Version gemessen).
      const filter = scopeOf(opts, roles);
      const boost = Object.entries(ROLE_BOOST).map(([role, w]) => `WHEN '${role}' THEN ${w}`).join(" ");
      const body = `${FROM_FTS} WHERE transcript_fts MATCH ?${filter.sql}`;
      const rows = db.prepare(
        `SELECT l.session_id, l.seq, l.ts, l.role,
                snippet(transcript_fts, 0, ?, ?, '…', ${TranscriptQueryLimits.snippetWords}) AS snippet,
                transcript_fts.rank AS rank,
                s.title AS title, COALESCE(s.project, '') AS project, COALESCE(s.archived, 0) AS archived
         ${body}
         ORDER BY transcript_fts.rank * CASE l.role ${boost} ELSE 1 END ASC, l.ts DESC
         LIMIT ? OFFSET ?`,
      ).all(SNIPPET_MARK_OPEN, SNIPPET_MARK_CLOSE, match, ...filter.params, limit, offset) as FtsRow[];
      const total = (db.prepare(`SELECT count(*) AS n ${body}`).get(match, ...filter.params) as { n: number }).n;
      const perSession = new Map((db.prepare(`SELECT l.session_id AS id, count(*) AS c ${body} GROUP BY l.session_id`).all(match, ...filter.params) as { id: string; c: number }[]).map((r) => [r.id, r.c]));
      // Facetten ohne Rollenfilter, aber mit Projekt-/Sitzungsfilter.
      return { rows, total, perSession, facets: facets(match, scopeOf(opts, [])) };
    },
    scanRows(terms, opts, roles, limit, offset) {
      const like = terms.map(() => "lower(l.text) LIKE ? ESCAPE '\\'").join(" AND ");
      const likeParams = terms.map((t) => `%${t.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      const filter = scopeOf(opts, roles);
      const where = `WHERE ${like}${filter.sql}`;
      const rows = db.prepare(
        `SELECT l.session_id, l.seq, l.ts, l.role, l.text,
                count(*) OVER (PARTITION BY l.session_id) AS session_hits,
                s.title AS title, COALESCE(s.project,'') AS project, COALESCE(s.archived,0) AS archived
         FROM transcript_lines l
         LEFT JOIN sessions s ON s.id = l.session_id
         ${where}
         ORDER BY l.ts DESC, l.seq DESC
         LIMIT ? OFFSET ?`,
      ).all(...likeParams, ...filter.params, limit, offset) as ScanRow[];
      const total = (db.prepare(`SELECT count(*) AS n FROM transcript_lines l LEFT JOIN sessions s ON s.id = l.session_id ${where}`).get(...likeParams, ...filter.params) as { n: number }).n;
      const scope = scopeOf(opts, []);
      const facetRows = db.prepare(
        `SELECT l.role AS role, count(*) AS c
         FROM transcript_lines l LEFT JOIN sessions s ON s.id = l.session_id
         WHERE ${like}${scope.sql}
         GROUP BY l.role`,
      ).all(...likeParams, ...scope.params) as { role: TranscriptRole; c: number }[];
      return { rows, total, facets: facetRows.map((r) => ({ role: r.role, count: r.c })) };
    },
  };
}

/** Gesprächssuche (ADR-0191): je Gespräch über den Index `(session_id, seq)`, nie über die Zeilen aller Sessions. */
export function createSqliteConversationStore(db: SearchDb): ConversationStore {
  return {
    conversationsOf(project) {
      const rows = db.prepare(
        `SELECT s.id, COALESCE(s.title, '') AS title, s.archived, s.updated_at,
                (SELECT l.id FROM transcript_lines l WHERE l.session_id = s.id ORDER BY l.seq LIMIT 1) AS first_line
         FROM sessions s WHERE s.project = ?`,
      ).all(project) as { id: string; title: string; archived: number; updated_at: string; first_line: number | null }[];
      return rows.map((row) => ({ id: row.id, title: row.title, archived: row.archived === 1, updatedAt: row.updated_at, firstLineId: row.first_line }));
    },
    conversationLines(sessionId, afterSeq) {
      return db.prepare("SELECT seq, ts, role, text FROM transcript_lines WHERE session_id = ? AND seq > ? AND role IN ('user', 'assistant') ORDER BY seq")
        .all(sessionId, afterSeq) as ConversationLine[];
    },
    conversationText(sessionId, seq) {
      const row = db.prepare("SELECT text FROM transcript_lines WHERE session_id = ? AND seq = ? AND role IN ('user', 'assistant')").get(sessionId, seq) as { text: string } | undefined;
      return row?.text ?? null;
    },
  };
}
