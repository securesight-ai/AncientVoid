import {
  SNIPPET_MARK_CLOSE,
  SNIPPET_MARK_OPEN,
  TranscriptQueryLimits,
  type SessionTextHit,
  type TranscriptRole,
} from "@ancientvoid/contracts";

export interface IndexedLine {
  seq: number;
  ts: string;
  role: TranscriptRole;
  text: string;
}

/** Zeile, wie der FTS5-Durchlauf sie liefert. */
export interface FtsRow {
  session_id: string;
  seq: number;
  ts: string;
  role: TranscriptRole;
  snippet: string;
  rank: number;
  title: string | null;
  project: string;
  archived: number;
}

export function rowsToHits(rows: readonly FtsRow[], perSession: ReadonlyMap<string, number>): SessionTextHit[] {
  return rows.map((r) => ({
    sessionId: r.session_id,
    seq: r.seq,
    ts: r.ts,
    role: r.role,
    snippet: r.snippet,
    score: Number((-r.rank).toFixed(4)),
    sessionTitle: r.title,
    project: r.project,
    archived: r.archived === 1,
    sessionHits: perSession.get(r.session_id) ?? 0,
  }));
}

/** `LIKE`-Wertung abschalten, ohne Buchstaben zu schlucken: `%`, `_` und `\`
 * sind in Mustern Metazeichen, in Projektpfaden normal. */
export function likeEscape(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** FTS5 ist kein Muss: nicht jeder `node:sqlite`-Build hat es einkompiliert.
 * Der Scanner ist die ehrliche Rückfallstufe — gleiche Treffer, andere Reihenfolge. */

/** Suchanfrage → FTS5-Ausdruck. Jeder Begriff wird als Präfix gesucht
 * („suche“ findet „Suche“ und „suchend“); was nach FTS5-Syntax aussieht
 * (`OR`, `NOT`, Klammern, Doppelpunkt) ist vorher auf Wörter zurückgeschnitten.
 * Ein einzelner `"Phrasen"`-Begriff bleibt eine Phrase.
 *
 * Punkt, Schrägstrich, Doppelpunkt und Co. sind keine Wortbestandteile: FTS5
 * zerlegt `tokdeck.env.key` in vier Tokens. Ein Begriff wie
 * `tokdeck.env.key` muss deshalb als **Phrase** dieser Tokens gesucht werden —
 * sonst sucht man den Dateinamen eines Tools und findet ihn nicht, obwohl jede
 * Zeile ihn enthält. */
export const FTS_TOKEN_SPLIT = /[^\p{L}\p{N}']+/u;

export function ftsPhrase(token: string): string | null {
  const parts = token.split(FTS_TOKEN_SPLIT).filter((p) => p.length > 0);
  if (!parts.length) return null;
  return `"${parts.join(" ").replace(/"/g, '""')}"*`;
}

export function buildFtsQuery(q: string): { match: string; terms: string[] } | null {
  const trimmed = q.trim();
  if (!trimmed) return null;
  const phrase = /^"(.+)"$/.exec(trimmed);
  if (phrase?.[1]?.trim()) {
    const inner = phrase[1].trim().replace(/"/g, '""');
    return { match: `"${inner}"`, terms: [inner.replace(/""/g, '"')] };
  }
  const raw = trimmed.split(/[\s,;]+/).filter((t) => t.length > 0);
  const parts = raw.map(ftsPhrase).filter((m): m is string => m !== null);
  if (!parts.length) return null;
  // Zitiert + Präfix: die Anführungszeichen halten alles, was nach FTS5-Syntax
  // aussieht (or, NOT, Klammern, Doppelpunkt), sauber als Wort — und die
  // Leerzeichen darin sind genau die Trenner, die der Index auch gesetzt hat.
  return { match: parts.join(" "), terms: raw };
}

/** Edit-Distanz mit Schnitt: ab `max` Unterschieden hört die Rechnung auf —
 * die Wortliste des Index hat zehntausende Einträge, man vergleicht nicht zur
 * Freude. Rückgabe: Distanz, oder `max + 1` wenn sie darüber liegt. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev: number[] = [];
  for (let j = 0; j <= b.length; j++) prev.push(j);
  for (let i = 1; i <= a.length; i++) {
    const cur: number[] = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const v = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev.length = 0;
    prev.push(...cur);
  }
  return prev[b.length] ?? max + 1;
}

/** „tokdek“ steckt Buchstabe für Buchstabe in „tokdeck“ (ein Zeichen fehlt).
 * Tippen lässt Zeichen weg — das ist die häufigste deutsche Suchpanne neben
 * der Vertipplung, und eine Teilfolge ist billiger als jede Rechtschreibprüfung. */
export function isSubsequence(needle: string, hay: string): boolean {
  let at = 0;
  for (const ch of hay) {
    if (ch === needle[at]) at++;
    if (at === needle.length) return true;
  }
  return at === needle.length;
}

/** Kandidaten aus der Wortliste für einen vermutlich verschriebenen Begriff:
 * gleiche Länge (±2), Edit-Distanz 1 (ab acht Zeichen 2), oder die Eingabe ist
 * Teilfolge des Wortes. Kurze Begriffe (< 5) bleiben verschont — sonst findet
 * „und“ plötzlich „undd“. */
export function rankCandidates(term: string, candidates: Iterable<string>, limit = 3): string[] {
  const q = term.toLowerCase();
  if (q.length < 5) return [];
  const max = q.length >= 8 ? 2 : 1;
  const scored: { term: string; d: number }[] = [];
  for (const c of candidates) {
    if (c === q || Math.abs(c.length - q.length) > 2) continue;
    const d = editDistance(q, c, max);
    if (d <= max) {
      scored.push({ term: c, d });
      continue;
    }
    if (c.length > q.length && isSubsequence(q, c)) scored.push({ term: c, d: max + 1 });
  }
  scored.sort((x, y) => x.d - y.d || x.term.length - y.term.length || (x.term < y.term ? -1 : 1));
  return scored.slice(0, limit).map((s) => s.term);
}

/** Snippet für den Scan-Fallback: Fenster um den ersten Fund, alle Fundwörter
 * darin markiert — dasselbe Markerpaar wie FTS5, die PWA unterscheidet nicht. */
export function scanSnippet(text: string, terms: string[]): string {
  const lower = text.toLowerCase();
  const found: { at: number; len: number }[] = [];
  for (const term of terms) {
    const needle = term.toLowerCase();
    if (!needle) continue;
    for (let at = lower.indexOf(needle); at >= 0; at = lower.indexOf(needle, at + needle.length)) {
      found.push({ at, len: needle.length });
    }
  }
  if (!found.length) return text.replace(/\s+/g, " ").trim().slice(0, 220);
  found.sort((a, b) => a.at - b.at);
  const first = found[0]!;
  const start = Math.max(0, first.at - 140);
  const end = Math.min(text.length, first.at + 320);
  // Fenster erst markieren (Positionen gelten in `text`), dann Whitespace
  // glätten — umgekehrt würden die Markierungen an der Stelle vorbeirutschen.
  let out = "";
  let cursor = start;
  for (const f of found) {
    if (f.at >= end) break;
    if (f.at < cursor) continue; // überlappende Funde nicht doppelt einrahmen
    out += text.slice(cursor, f.at) + SNIPPET_MARK_OPEN + text.slice(f.at, f.at + f.len) + SNIPPET_MARK_CLOSE;
    cursor = f.at + f.len;
  }
  out += text.slice(cursor, end);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < text.length ? "…" : "";
  return (prefix + out.replace(/\s+/g, " ").trim() + suffix).slice(0, TranscriptQueryLimits.snippetMaxChars);
}
