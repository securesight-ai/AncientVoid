import { clip } from "./clip.ts";

/**
 * Title and last words of a Claude Code transcript (ADR-0040). Transcripts
 * reach tens of MB, so only a head and a tail window are read — Claude
 * itself keeps `ai-title` and `last-prompt` entries current, and they sit
 * near the end.
 */
export interface ClaudeTranscriptMeta {
  title: string | null;
  preview: string | null;
  /** EPIC-P34 T34.7: Arbeitsverzeichnis laut Transkript (absolut) — das echte Projekt. */
  cwd: string | null;
}

const TITLE_MAX = 80;
const PREVIEW_MAX = 160;

/** Text the CLI injects as "user" turns — not something the person said. */
const WRAPPER = /^(?:<(?:command-|local-command|system-reminder|bash-|task-notification)|Caveat:|\[Request interrupted)/;

function userText(entry: Record<string, unknown>): string | null {
  if (entry.type !== "user" || entry.isMeta === true || entry.isSidechain === true) return null;
  const message = entry.message as { content?: unknown } | undefined;
  const content = message?.content;
  let text = "";
  if (typeof content === "string") text = content;
  else if (Array.isArray(content)) {
    text = content
      .map((block) => (block && typeof block === "object" && (block as { type?: unknown }).type === "text" ? String((block as { text?: unknown }).text ?? "") : ""))
      .join(" ");
  }
  const trimmed = text.trim();
  return trimmed && !WRAPPER.test(trimmed) ? trimmed : null;
}

function lastOf(list: Record<string, unknown>[], type: string, key: string): string | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const entry = list[i]!;
    if (entry.type === type && typeof entry[key] === "string" && entry[key]) return entry[key] as string;
  }
  return null;
}

export function extractClaudeMeta(head: Record<string, unknown>[], tail: Record<string, unknown>[]): ClaudeTranscriptMeta {
  const firstPrompt = head.map(userText).find((t) => t !== null) ?? null;
  const lastPrompt = lastOf(tail, "last-prompt", "lastPrompt") ?? tail.map(userText).filter((t) => t !== null).pop() ?? null;
  const title = lastOf(tail, "ai-title", "aiTitle") ?? lastOf(head, "ai-title", "aiTitle") ?? firstPrompt;
  const cwd = head.map((e) => e.cwd).find((c): c is string => typeof c === "string" && c.startsWith("/")) ?? null;
  return {
    title: title ? clip(title.split("\n").find((l) => l.trim()) ?? title, TITLE_MAX) : null,
    preview: lastPrompt ? clip(lastPrompt, PREVIEW_MAX) : null,
    cwd,
  };
}
