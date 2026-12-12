import { join } from "node:path";
import {
  DEFAULT_TRANSCRIPT_ROLES,
  TranscriptQueryLimits,
  type SearchIndexState,
} from "@ancientvoid/contracts";
import { searchIo } from "./io-defaults.ts";
import type { SearchDb, SearchIo } from "./ports.ts";
import { buildFtsQuery, ftsPhrase, type IndexedLine } from "./fts-query.ts";
import { SessionTextQuery } from "./session-text-query.ts";
import { type SessionTextSearchOptions, type SessionTextSearchResult, type StateRow } from "./session-text-types.ts";
import { MAX_TEXT_CHARS, eventText, roleFor, str } from "./transcript-text.ts";

/**
 * Suche (Nachschärfe 2026-11-22): Volltextindex über die **Sessiontexte** —
 * Fragen, Antworten, Denk- und Werkzeitspuren aller Sessions, die der Hub
 * sowieso schon hält (`sessions/<id>/events.jsonl` + ihre Blobs, ADR-P0-2).
 *
 * K7: der Index ist **ableitbar**. `transcript_state.byte_offset` pro Session
 * macht ihn zum fortgeschriebenen Schwanz der JSONL; löschen + nächster
 * Refresh stellt ihn vollständig wieder her.
 *
 * EPIC-P112 T112.23: Datei-I/O hinter SearchIo.
 */

/** Lesefenster pro Nachziehen (groß genug, dass ein Zug mit hunderten
 * Ereignissen in einem Durchlauf hereinkommt). */
const READ_CHUNK_BYTES = 128 * 1024;

export { eventText } from "./transcript-text.ts";
export {
  buildFtsQuery,
  editDistance,
  isSubsequence,
  rankCandidates,
  scanSnippet,
} from "./fts-query.ts";

export class SessionTextIndex {
  private readonly db: SearchDb;
  private readonly dataDir: string;
  private readonly io: SearchIo;
  private readonly query: SessionTextQuery;
  private schemaReady = false;
  private lastRefreshMs = 0;

  constructor(db: SearchDb, dataDir: string, opts: { fts?: boolean; io?: SearchIo } = {}) {
    this.db = db;
    this.dataDir = dataDir;
    this.io = opts.io ?? searchIo();
    // `fts:false` ist der Haken, um den Rückfall zu prüfen (und der Ehrlich-
    // keitspfad, wenn der SQLite-Build kein FTS5 hat): selber Bestand, eigener
    // Durchlauf, eigene Reihenfolge.
    this.query = new SessionTextQuery(db, opts.fts ?? true);
  }

  engine(): SearchIndexState["engine"] {
    return this.query.useFts ? "fts5" : "scan";
  }

  /** FTS-Tabelle + Trigger liegen bewusst hier und nicht in der Migration:
   * fehlt FTS5 im SQLite-Build, wirft nur dieser Schritt — der Hub läuft und
   * sucht im Durchlauf, statt beim Start zu sterben. */
  ensureSchema(): void {
    if (this.schemaReady) return;
    this.db.prepare("SELECT 1 FROM transcript_lines LIMIT 1").get();
    if (this.query.useFts) {
      try {
        this.db.exec(`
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
          -- Wortliste des Index: nötig, um einen verschriebenen Begriff gegen
          -- die vorhandenen Wörter zu halten („tokdek“ -> „tokdeck“). Sie wird
          -- vom Index gepflegt, kostet also keine eigene Pflege.
          CREATE VIRTUAL TABLE IF NOT EXISTS transcript_vocab USING fts5vocab(
            transcript_fts,
            instance
          );
        `);
      } catch {
        // Doch kein FTS5 im Build: der Durchlauf übernimmt, der Hub bleibt
        // handlungsfähig und meldet `engine: "scan"` statt zu sterben.
        this.query.useFts = false;
      }
    }
    this.schemaReady = true;
  }

  private sessionsRoot(): string {
    return join(this.dataDir, "sessions");
  }

  private blobPath(sessionId: string, hash: string): string {
    return join(this.sessionsRoot(), sessionId, "blobs", hash);
  }

  /** Liest ab `offset` bis zum Ende und liefert nur vollständige Zeilen zurück;
   * der zurückgegebene Offset zeigt hinter die letzte `\n`. Ein angebrochener
   * Schwanz (der Hub schreibt gerade) wird beim nächsten Mal gelesen. */
  private async readNewLines(path: string, offset: number): Promise<{ lines: string[]; offset: number; size: number; mtimeMs: number }> {
    const handle = await this.io.openRead(path);
    try {
      const info = await handle.stat();
      const chunks: Uint8Array[] = [];
      let pos = offset;
      const buf = new Uint8Array(READ_CHUNK_BYTES);
      while (pos < info.size) {
        const { bytesRead } = await handle.read(buf, 0, Math.min(buf.length, info.size - pos), pos);
        if (bytesRead === 0) break;
        chunks.push(buf.slice(0, bytesRead));
        pos += bytesRead;
      }
      const raw = Buffer.concat(chunks).toString("utf8");
      const lastBreak = raw.lastIndexOf("\n");
      if (lastBreak < 0) return { lines: [], offset, size: info.size, mtimeMs: info.mtimeMs };
      const consumed = raw.slice(0, lastBreak);
      return {
        lines: consumed.split("\n").filter((l) => l.trim()),
        offset: offset + this.io.byteLength(consumed) + 1,
        size: info.size,
        mtimeMs: info.mtimeMs,
      };
    } finally {
      await handle.close();
    }
  }

  /** Lädt den ausgelagerten Payload eines Ereignisses (K5-Blob). Fehlt die
   * Datei (bereits aufgeräumt), reicht die Zeilen-Vorschau — ein Fund in der
   * Vorschau ist besser als ein fehlender Treffer, und mehr gibt der Bestand
   * ehrlich nicht her. */
  private async payloadOf(ev: Record<string, unknown>, sessionId: string, cache: Map<string, Record<string, unknown>>): Promise<Record<string, unknown>> {
    const payload = (ev.payload && typeof ev.payload === "object" ? ev.payload : {}) as Record<string, unknown>;
    const ref = str(ev.blobRef);
    if (!ref) return payload;
    const hash = ref.replace(/^sha256:/, "");
    const hit = cache.get(hash);
    if (hit) return hit;
    try {
      const handle = await this.io.openRead(this.blobPath(sessionId, hash));
      try {
        const info = await handle.stat();
        const buf = new Uint8Array(Math.min(info.size, MAX_TEXT_CHARS * 2));
        const { bytesRead } = await handle.read(buf, 0, buf.length, 0);
        const parsed = JSON.parse(Buffer.from(buf.subarray(0, bytesRead)).toString("utf8")) as unknown;
        const full = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : payload;
        cache.set(hash, full);
        return full;
      } finally {
        await handle.close();
      }
    } catch {
      return payload;
    }
  }

  private dropSessionRows(sessionId: string): void {
    this.db.prepare("DELETE FROM transcript_lines WHERE session_id = ?").run(sessionId);
    this.db.prepare("DELETE FROM transcript_state WHERE session_id = ?").run(sessionId);
  }

  /** Zieht die JSONL-Schwänze nach. `sessionIds` begrenzt auf Einzelfälle
   * (z. B. direkt nach einem Zug); ohne Angabe alle Sessions auf der Platte.
   * Kostet im Normalbetrieb das Nachlesen weniger Kilobyte. */
  async refresh(sessionIds?: string[]): Promise<{ sessions: number; lines: number }> {
    this.ensureSchema();
    const ids =
      sessionIds ??
      (await this.io.readdir(this.sessionsRoot()).catch(() => []))
        .filter((e) => e.isDirectory())
        .map((e) => e.name);
    const stateRows = this.db.prepare("SELECT session_id, byte_offset, size, mtime_ms FROM transcript_state").all() as unknown as StateRow[];
    const state = new Map(stateRows.map((r) => [r.session_id, r]));
    let touched = 0;
    let inserted = 0;

    for (const sessionId of ids) {
      const path = join(this.sessionsRoot(), sessionId, "events.jsonl");
      const info = await this.io.stat(path);
      const before = state.get(sessionId);
      if (!info) {
        // Session aufgeräumt: Indexzeilen mitnehmen, sonst wirbt ein Löschum
        // weiter in jeder Trefferliste.
        if (before) this.dropSessionRows(sessionId);
        continue;
      }
      let offset = before?.byte_offset ?? 0;
      if (info.size < offset) {
        // Datei neu geschrieben (K7-Restore, Konversion): von vorn.
        this.dropSessionRows(sessionId);
        offset = 0;
      }
      const { lines, offset: newOffset, size, mtimeMs } = await this.readNewLines(path, offset);
      if (!lines.length && offset === newOffset) {
        if (before && (before.size !== size || before.mtime_ms !== mtimeMs)) {
          this.db
            .prepare("INSERT INTO transcript_state (session_id, byte_offset, size, mtime_ms, indexed_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(session_id) DO UPDATE SET size = excluded.size, mtime_ms = excluded.mtime_ms")
            .run(sessionId, newOffset, size, mtimeMs, new Date().toISOString());
        }
        continue;
      }
      const blobCache = new Map<string, Record<string, unknown>>();
      const records: IndexedLine[] = [];
      for (const line of lines) {
        let ev: Record<string, unknown>;
        try {
          const parsed = JSON.parse(line) as unknown;
          if (!parsed || typeof parsed !== "object") continue;
          ev = parsed as Record<string, unknown>;
        } catch {
          continue; // angebrochene Zeile — beim nächsten Mal vollständig
        }
        const payload = await this.payloadOf(ev, sessionId, blobCache);
        const text = eventText(ev, payload);
        const role = roleFor(String(ev.type ?? ""));
        if (!text || !role) continue;
        records.push({
          seq: typeof ev.seq === "number" ? ev.seq : 0,
          ts: str(ev.ts) ?? "",
          role,
          text,
        });
      }
      this.db.exec("BEGIN");
      try {
        const ins = this.db.prepare("INSERT INTO transcript_lines (session_id, seq, ts, role, text) VALUES (?, ?, ?, ?, ?)");
        for (const r of records) ins.run(sessionId, r.seq, r.ts, r.role, r.text);
        this.db
          .prepare(
            `INSERT INTO transcript_state (session_id, byte_offset, size, mtime_ms, events, indexed_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(session_id) DO UPDATE SET byte_offset = excluded.byte_offset, size = excluded.size,
               mtime_ms = excluded.mtime_ms, events = transcript_state.events + excluded.events, indexed_at = excluded.indexed_at`,
          )
          .run(sessionId, newOffset, size, mtimeMs, records.length, new Date().toISOString());
        this.db.exec("COMMIT");
      } catch (err) {
        this.db.exec("ROLLBACK");
        throw err;
      }
      touched += 1;
      inserted += records.length;
    }

    // Sessions, die es auf der Platte nicht mehr gibt, fallen aus dem Index.
    const onDisk = new Set(
      (await this.io.readdir(this.sessionsRoot()).catch(() => []))
        .filter((e) => e.isDirectory())
        .map((e) => e.name),
    );
    for (const row of stateRows) if (!onDisk.has(row.session_id)) this.dropSessionRows(row.session_id);

    if (touched) this.lastRefreshMs = Date.now();
    else if (!this.lastRefreshMs) this.lastRefreshMs = Date.now();
    return { sessions: touched, lines: inserted };
  }

  /** Nur bei Bedarf nachziehen — eine Suche soll nicht jedes Mal das halbe
   * dataDir antippen, aber auch nie gegen einen Stand von gestern fragen. */
  async refreshIfStale(maxAgeMs = 2_000): Promise<void> {
    if (Date.now() - this.lastRefreshMs <= maxAgeMs) return;
    await this.refresh();
  }

  async state(): Promise<SearchIndexState> {
    this.ensureSchema();
    const rows = this.db.prepare("SELECT COUNT(*) AS lines, COUNT(DISTINCT session_id) AS sessions FROM transcript_lines").all() as unknown as { lines: number; sessions: number }[];
    const at = this.db.prepare("SELECT MAX(indexed_at) AS at FROM transcript_state").all() as unknown as { at: string | null }[];
    return {
      engine: this.engine(),
      sessions: rows[0]?.sessions ?? 0,
      lines: rows[0]?.lines ?? 0,
      indexedAt: at[0]?.at ?? null,
    };
  }

  async dropSession(sessionId: string): Promise<void> {
    this.ensureSchema();
    this.dropSessionRows(sessionId);
  }

  /** Volltextsuche über die Sessiontexte in drei Stufen (siehe SessionTextQuery). */
  async search(opts: SessionTextSearchOptions): Promise<SessionTextSearchResult> {
    this.ensureSchema();
    const limit = Math.max(1, Math.min(opts.limit ?? TranscriptQueryLimits.defaultLimit, TranscriptQueryLimits.maxLimit));
    const offset = Math.max(0, opts.offset ?? 0);
    const roles = opts.roles ?? DEFAULT_TRANSCRIPT_ROLES;
    const index = await this.state();
    const q = this.query;

    const built = q.useFts ? buildFtsQuery(opts.q) : null;
    if (!built) return q.searchScan(opts, limit, offset, roles, index);

    const phrases = built.terms.map(ftsPhrase).filter((m): m is string => m !== null);
    const andMatch = phrases.join(" ");
    const withSuggest = (r: SessionTextSearchResult): SessionTextSearchResult =>
      r.mode === "typo" ? r : { ...r, ...q.suggestFor(built.terms, opts, roles, r.total) };
    if (q.probeFts(andMatch, opts, roles)) {
      return withSuggest({ ...q.runFts(andMatch, opts, limit, offset, roles), mode: "and", index });
    }
    const part = q.searchScan(opts, limit, offset, roles, index);
    if (part.total > 0) return withSuggest(part);
    if (phrases.length > 1) {
      const orMatch = phrases.join(" OR ");
      if (q.probeFts(orMatch, opts, roles)) {
        return withSuggest({ ...q.runFts(orMatch, opts, limit, offset, roles), mode: "or", index });
      }
    }
    const typo = q.typoTier(built.terms, opts, roles);
    if (typo) {
      return { ...q.runFts(typo.match, opts, limit, offset, roles), mode: "typo", corrected: typo.terms, index };
    }
    return { hits: [], total: 0, mode: "and", facets: q.scopeFacets(andMatch, opts), index };
  }
}
