import { SNIPPET_MARK_CLOSE, SNIPPET_MARK_OPEN } from "@ancientvoid/contracts";
import { wordsOf } from "../domain/words.ts";

const SNIPPET_CHARS = 150;

/** Schreibzeichen von Markdown: Im Ausschnitt liest niemand Sternchen, Rauten und Tabellenstriche. */
const DECORATION = /[*`#>|~[\]]+|-{3,}/g;

/**
 * Der Ausschnitt um die dichteste Fundstelle, an Wortgrenzen geschnitten, Fundwörter mit den Markern des Vertrags umschlossen.
 * Ohne Fundwort der Anfang des Textes.
 */
export function markedSnippet(raw: string, wanted: ReadonlySet<string>, max = SNIPPET_CHARS): string {
  const text = raw.replace(DECORATION, "").replace(/\s+/g, " ").trim();
  const hits = wordsOf(text).filter((word) => wanted.has(word.form)).sort((a, b) => a.at - b.at || b.len - a.len);
  let from = 0;
  let most = 0;
  for (const [i, first] of hits.entries()) {
    const seen = new Set<string>();
    for (let k = i; k < hits.length && hits[k]!.at + hits[k]!.len - first.at <= max * 0.75; k += 1) seen.add(hits[k]!.form);
    if (seen.size > most) [most, from] = [seen.size, first.at];
  }
  let start = Math.max(0, from - Math.round(max * 0.25));
  if (text.length <= max) start = 0;
  else if (start > 0) start = Math.min(start, text.length - max);
  if (start > 0) start = Math.min(from, text.indexOf(" ", start) + 1);
  let end = Math.min(text.length, start + max);
  if (end < text.length) end = Math.max(text.lastIndexOf(" ", end), start + 1);
  let out = start > 0 ? "…" : "";
  let cursor = start;
  for (const hit of hits) {
    if (hit.at < cursor || hit.at + hit.len > end) continue;
    out += `${text.slice(cursor, hit.at)}${SNIPPET_MARK_OPEN}${text.slice(hit.at, hit.at + hit.len)}${SNIPPET_MARK_CLOSE}`;
    cursor = hit.at + hit.len;
  }
  return `${out}${text.slice(cursor, end)}${end < text.length ? "…" : ""}`;
}
