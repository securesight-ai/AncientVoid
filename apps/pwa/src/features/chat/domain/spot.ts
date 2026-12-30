import { SNIPPET_MARK_CLOSE, SNIPPET_MARK_OPEN } from "@ancientvoid/contracts";
import type { ChatEntry } from "./transcript.ts";

/** Ein Ausschnitt aus einem Fund, zerlegt in gewöhnlichen Text und Fundwörter. */
export interface SnippetPiece {
  text: string;
  hit: boolean;
}

const MARKS = new RegExp(`${SNIPPET_MARK_OPEN}([^${SNIPPET_MARK_CLOSE}]*)${SNIPPET_MARK_CLOSE}`, "u");

export function snippetPieces(snippet: string): SnippetPiece[] {
  return snippet.split(MARKS).map((text, i) => ({ text, hit: i % 2 === 1 })).filter((piece) => piece.text !== "");
}

/** Die Fundwörter eines Ausschnitts, jedes einmal. */
export function foundWords(snippet: string): string[] {
  return [...new Set(snippetPieces(snippet).flatMap((piece) => (piece.hit ? [piece.text] : [])))];
}

/** Der Eintrag, in dem diese Nachricht steht. Zwischenansagen zeigt der Chat nicht; dann gilt der nächste. */
export function entryAt(entries: readonly ChatEntry[], seq: number): ChatEntry | null {
  return entries.find((entry) => (entry.kind === "answer" ? entry.endSeq : entry.seq) >= seq) ?? entries.at(-1) ?? null;
}
