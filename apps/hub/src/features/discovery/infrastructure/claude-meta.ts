import { extractClaudeMeta, type ClaudeTranscriptMeta } from "../domain/claude-meta.ts";
import { headAndTail } from "./text.ts";

const HEAD_BYTES = 96 * 1024;
const TAIL_BYTES = 256 * 1024;
const CACHE_MAX = 4000;

/** Results are cached per file version (mtime + size). */
const cache = new Map<string, { mtimeMs: number; size: number; meta: ClaudeTranscriptMeta }>();

export function readClaudeMeta(path: string, stat: { size: number; mtimeMs: number }): ClaudeTranscriptMeta {
  const hit = cache.get(path);
  if (hit && hit.mtimeMs === stat.mtimeMs && hit.size === stat.size) return hit.meta;
  let meta: ClaudeTranscriptMeta = { title: null, preview: null, cwd: null };
  try {
    const { head, tail } = headAndTail(path, stat.size, HEAD_BYTES, TAIL_BYTES);
    meta = extractClaudeMeta(head, tail);
  } catch {
    // unreadable file: the row stays, just without a title (K9 — the scan reports the file itself)
  }
  if (cache.size >= CACHE_MAX) cache.clear();
  cache.set(path, { mtimeMs: stat.mtimeMs, size: stat.size, meta });
  return meta;
}
