import type { EmittedStreamFrame } from "@ancientvoid/contracts";
import { lastAnswerOf, type ChatEntry } from "./transcript.ts";

/**
 * Chat-Fassade — die wachsende Antwort.
 *
 * Der Hub schickt Teiltexte als transiente Rahmen (ADR-0083: gebündelt, spätestens nach
 * 150 Millisekunden), das fertige Ereignis kommt erst am Ende des Blocks. Diese Datei führt
 * die Rahmen zu dem Text zusammen, der schon sichtbar ist, und entscheidet, wann das
 * fertige Ereignis die Blase übernimmt. Rein — kein Dom, keine Hooks, gut prüfbar.
 */
export interface ChatLive {
  /** Die laufende Rahmenfolge; leer, wenn der Block zu Ende ist. */
  turnId: string;
  /** Was der Mensch schon lesen kann. */
  text: string;
}

export const NO_LIVE: ChatLive = { turnId: "", text: "" };

/** Die Rahmen einer Serie in den bisherigen Zustand mischen. Denk-Teiltexte bleiben draußen. */
export function liveWithFrames(current: ChatLive, frames: readonly EmittedStreamFrame[]): ChatLive {
  let turnId = current.turnId;
  let text = current.text;
  for (const frame of frames) {
    if (frame.stream !== "assistant" || frame.text === "") continue;
    if (frame.turnId !== turnId) {
      turnId = frame.turnId;
      text = "";
    }
    text += frame.text;
    // Der Block endet: der Text bleibt stehen, bis das Ereignis ihn übernimmt.
    if (frame.final) turnId = "";
  }
  return text === "" ? NO_LIVE : { turnId, text };
}

/**
 * Ist die fertige Antwort da? Dann gibt die wachsende Blase sie ab.
 *
 * Maßgeblich ist die Reihenfolge der Ereignisse: die Antwort zu der letzten Frage muss ein
 * eigenes Ereignis sein (ihre Nummer liegt hinter der der Frage), und ihr Volltext muss
 * geladen sein — lange Antworten legt der Hub in den Auslagerungsspeicher (K5) und schickt
 * im Ereignis nur den Anfang. Solange der fehlt, bleibt die wachsende Blase stehen, damit
 * niemand eine angeschnittene Antwort zu lesen bekommt.
 */
export function liveIsSettled(live: ChatLive, entries: readonly ChatEntry[]): boolean {
  if (live.text === "") return false;
  let frage = -1;
  let antwort = -1;
  for (const entry of entries) {
    if (entry.kind === "question") frage = Math.max(frage, entry.seq);
    else antwort = Math.max(antwort, entry.seq);
  }
  if (antwort <= frage) return false;
  const last = lastAnswerOf(entries);
  return last !== null && last.blobRef === null;
}
