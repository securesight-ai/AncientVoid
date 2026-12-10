/**
 * EPIC-P106 T106.37 — was andere Flächen und die Composition von discovery brauchen
 * (Schnittplan discovery, `application/api.ts`). Die Implementierung wohnt in `infrastructure/`.
 */
import type { DiscoveredSession } from "@ancientvoid/contracts";

/** Ein offener Claude-Code-Lauf am PC (`claude agents --json`). */
export interface ClaudeLiveSession {
  sessionId: string;
  kind: "interactive" | "background";
  /** The name Claude Code gave the session (a good title when we have none). */
  name: string | null;
  cwd: string;
  pid: number | null;
  /** idle, busy, blocked … as the CLI reports it. */
  state: string | null;
}

/** Wer sieht, welche Claude-Sitzungen am PC offen sind. */
export interface ClaudeLiveApi {
  list(): Promise<ClaudeLiveSession[]>;
  find(sessionId: string): Promise<ClaudeLiveSession | null>;
}

/** What the session record needs from opencode's store. */
export interface OpenCodeMirrorInfo {
  title: string | null;
  project: string | null;
  /** Milliseconds — newest message time, "is anything happening" signal. */
  lastActivityMs: number | null;
}

/** One mirrored chat contribution, already hub-shaped (pre-seq/ts). */
export interface MirrorEventInput {
  type: "user" | "assistant" | "thinking" | "tool_use" | "tool_result";
  summary: string;
  payload: Record<string, unknown>;
  ts: string;
}

/** Was die Sitzungsverwaltung von discovery braucht (Collaborator-Bindung in `composition/`). */
export interface DiscoveryApi {
  dedupeDiscovered(items: readonly DiscoveredSession[]): DiscoveredSession[];
  filterDiscovered(items: readonly DiscoveredSession[], query: { q?: string; adapter?: string }): DiscoveredSession[];
  pageDiscovered(items: readonly DiscoveredSession[], cursor: number, limit: number): { items: DiscoveredSession[]; nextCursor: number | null };
  defaultOpencodeDataDir(): string;
  readOpenCodeMirrorDelta(
    dataDir: string,
    nativeId: string,
    sinceMs: number,
  ): { info: OpenCodeMirrorInfo; watermark: number; events: MirrorEventInput[] } | null;
}
