// ADR-0146 (Regel 7): Spiegel der Plattform-Form — das Feature importiert nicht nach `core`,
// die Komposition reicht die echte Implementierung durch dieselbe Form ins Feature.
// EPIC-P112 T112.23: node:fs/crypto/child_process hinter SearchIo (infrastructure).
// EPIC-P112 T112.141: Qmd-Index, Projektdokumente und Peer-GET als fachliche Ports.
import type { TranscriptRole } from "@ancientvoid/contracts";
import type { SearchResult } from "../domain/search-result.ts";
import type { FtsRow, IndexedLine } from "./fts-query.ts";
import type { SessionTextSearchOptions, StateRow } from "./session-text-types.ts";

/** Minimale DB-Oberfläche (HubDatabase-kompatibel). */
export interface SearchDb {
  prepare(sql: string): {
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown;
    run(...params: unknown[]): { changes: number | bigint };
  };
  exec(sql: string): void;
}

/** Dirent ohne node:fs — application/presentation sehen nur diese Form. */
export interface SearchDirent {
  name: string;
  isDirectory(): boolean;
  isFile(): boolean;
}

/** Datei-Metadaten ohne node:fs Stats. */
interface SearchFileStat {
  isFile(): boolean;
  size: number;
  mtimeMs: number;
}

/** Lesender Dateigriff — offset-basiert, damit JSONL-Schwänze fortgeschrieben werden. */
interface SearchReadHandle {
  stat(): Promise<SearchFileStat>;
  read(buffer: Uint8Array, offset: number, length: number, position: number): Promise<{ bytesRead: number }>;
  close(): Promise<void>;
}

/**
 * Hafen für JSONL/Blobs/Discovery/qmd — application und presentation kennen nur diesen Griff;
 * infrastructure bindet node:* (P112 T112.23).
 */
export interface SearchIo {
  readdir(path: string): Promise<SearchDirent[]>;
  readFileUtf8(path: string): Promise<string>;
  /** null wenn die Datei fehlt oder nicht lesbar ist. */
  stat(path: string): Promise<SearchFileStat | null>;
  /**
   * Existenzprüfung für Pfadanker (project-policy).
   * `missing` = ENOENT/ENOTDIR/ENAMETOOLONG; `fatal` = anderer Fehler.
   */
  probePath(path: string): Promise<"exists" | "missing" | "fatal">;
  realpath(path: string): Promise<string>;
  openRead(path: string): Promise<SearchReadHandle>;
  byteLength(text: string): number;
  sha256Hex(content: string): string;
  execFile(
    file: string,
    args: readonly string[],
    options?: { cwd?: string; maxBuffer?: number },
  ): Promise<{ stdout: string; stderr: string }>;
}

/** qmd-Projektindex (T3.8): Prozess, Env und Verfügbarkeits-Cache liegen in infrastructure. */
export interface QmdIndex {
  isAvailable(): Promise<boolean>;
  indexStatus(projectPath: string): Promise<{ qmdAvailable: boolean; indexed: boolean }>;
  /** Idempotent; der erste Aufruf baut die Collection (kann Minuten dauern). */
  ensureIndexed(projectPath: string): Promise<void>;
  search(projectPath: string, query: string, limit?: number, excludeRelDirs?: readonly string[]): Promise<SearchResult[]>;
}

export interface ProjectDoc {
  path: string;
  /** Erste `# `-Überschrift der Datei — ehrlich null, wenn keine existiert. */
  title: string | null;
  bytes: number;
}

export interface ProjectFile {
  path: string;
  content: string;
  lineCount: number;
}

/** Markdown-Dokumente eines Projekts, wie der lokale Durchlauf sie liest. */
export interface ProjectMarkdown {
  /** Projektrelativer Pfad mit Schrägstrichen. */
  path: string;
  content: string;
}

/** Lese-Zugriff auf die Markdown-Dokumente eines Projekts (kein qmd nötig). */
export interface ProjectDocs {
  list(projectPath: string, excludeRelDirs?: readonly string[]): Promise<ProjectDoc[]>;
  /** null bei Pfad außerhalb des Projekts, fehlender Datei oder über 1 MB. */
  read(projectPath: string, relativePath: string): Promise<ProjectFile | null>;
  /** Nur lesbare Markdown-Dateien bis 512 KB, in Walk-Reihenfolge. */
  markdowns(projectPath: string, excludeRelDirs?: readonly string[]): AsyncIterable<ProjectMarkdown>;
}

/** Ein GET gegen einen Peer-Hub (HTTP liegt in infrastructure, wird injiziert). */
export type PeerGetJson = (peer: { url: string; token: string }, pathWithQuery: string, timeoutMs?: number) => Promise<{ status: number; json: unknown } | { status: number; json: null; note: string }>;

export interface PeerLike {
  hostId: string;
  url: string;
  token: string;
}
/** Eine Scan-Trefferzeile (Teilwort-Stufe, Text noch ungekürzt). */
export interface ScanRow {
  session_id: string;
  seq: number;
  ts: string;
  role: TranscriptRole;
  text: string;
  session_hits: number;
  title: string | null;
  project: string;
  archived: number;
}

/** Fachlicher Speicher des Sessiontext-Index; SQLite (FTS5) liegt dahinter (T112.125). */
export interface TranscriptStore {
  /** Wirft, wenn die Tabellen fehlen (Migration nicht gelaufen). */
  probeSchema(): void;
  /** Legt FTS-Tabelle, Trigger und Wortliste an; false, wenn der SQLite-Build kein FTS5 hat. */
  ensureFts(): boolean;
  stateRows(): StateRow[];
  dropSession(sessionId: string): void;
  /** Nur Größe/Zeitstempel einer Session fortschreiben, ohne neue Zeilen. */
  touchState(sessionId: string, offset: number, size: number, mtimeMs: number, indexedAt: string): void;
  /** Zeilen einfügen und den Lesestand fortschreiben — atomar. */
  appendLines(sessionId: string, lines: readonly IndexedLine[], offset: number, size: number, mtimeMs: number, indexedAt: string): void;
  counts(): { lines: number; sessions: number; indexedAt: string | null };
  ftsFacets(match: string, opts: SessionTextSearchOptions): { role: TranscriptRole; count: number }[];
  vocabTerms(prefix: string, cap: number): string[];
  ftsCount(match: string, opts: SessionTextSearchOptions, roles: readonly TranscriptRole[]): number;
  ftsProbe(match: string, opts: SessionTextSearchOptions, roles: readonly TranscriptRole[]): boolean;
  ftsRows(match: string, opts: SessionTextSearchOptions, roles: readonly TranscriptRole[], limit: number, offset: number): {
    rows: FtsRow[];
    total: number;
    perSession: Map<string, number>;
    facets: { role: TranscriptRole; count: number }[];
  };
  scanRows(terms: readonly string[], opts: SessionTextSearchOptions, roles: readonly TranscriptRole[], limit: number, offset: number): {
    rows: ScanRow[];
    total: number;
    facets: { role: TranscriptRole; count: number }[];
  };
}

/** Eine Frage oder Antwort, wie der Sessiontext-Index sie führt. */
export interface ConversationLine {
  seq: number;
  ts: string;
  role: TranscriptRole;
  text: string;
}

/** Lesezugriff der Gesprächssuche auf den vorhandenen Bestand (ADR-0191); sie schreibt nichts. */
export interface ConversationStore {
  /** `firstLineId` ändert sich, wenn der Bestand eines Gesprächs neu aufgebaut wurde; null = noch keine Zeile. */
  conversationsOf(project: string): { id: string; title: string; archived: boolean; updatedAt: string; firstLineId: number | null }[];
  /** Fragen und Antworten nach `afterSeq`, in Reihenfolge. */
  conversationLines(sessionId: string, afterSeq: number): ConversationLine[];
  conversationText(sessionId: string, seq: number): string | null;
}

/** Die Modell-Pforte aus Sicht der Suche; gebunden in der Composition (Regel 7: Form kopiert statt importiert). */
interface SearchPforte {
  schluessel(endpoint: string): string | null;
  durchlassen<T>(antrag: { endpoint: string; inhaber: string; priorität: "hintergrund"; warum: string; promptToken: null; maxToken: null }, fn: () => Promise<T>): Promise<T>;
}

/** Das Hilfsmodell des Hubs (`assistant.model`), dasselbe wie für Titel und Weiterfragen. */
export interface HelperModel {
  url: string;
  model: string;
  apiKey?: string | undefined;
  fetch: typeof fetch;
  pforte?: SearchPforte | undefined;
}

/** Doppelgang aus inference/pforte (ADR-0146): Ein Zug des Menschen geht vor. */
export function hintergrundAnfrage<T>(pforte: SearchPforte | undefined, model: string, url: string, inhaber: string, warum: string, fn: () => Promise<T>): Promise<T> {
  if (!pforte) return fn();
  return pforte.durchlassen({ endpoint: pforte.schluessel(model) != null ? model : url, inhaber, priorität: "hintergrund", warum, promptToken: null, maxToken: null }, fn);
}
