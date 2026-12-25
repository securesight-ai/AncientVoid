

import type { SessionFrame } from "./frame.ts";
import { remoteHost } from "../../../shared/session/host.ts";

import { connectTail, type NormalizedEvent, type TailConnection } from "../../../shared/session/ws.ts";

import { statusHintFromBatch } from "../domain/status-from-events.ts";

import { liveZuwachs, type LiveText } from "../domain/live-frames.ts";
import { messageStartsOf } from "../domain/chat-place.ts";

import { tailWindow } from "./last-prompt.ts";

import { tailGapEvent } from "../domain/tail-gap.ts";

import { BACKGROUND_FLUSH_MS, TAIL_ROWS } from "./tail-constants.ts";


export type TailConnectionRefs = {
  pendingRef: { current: NormalizedEvent[] };
  /** BUG-0467: der Strom, auf den der nächste Stapel trifft — er entscheidet, welcher Block eine Nachricht beginnt. */
  stromRef: { current: NormalizedEvent[] };
  flushRef: { current: number | null };
  activeRef: { current: boolean };
  floorSeqRef: { current: number };
  wsStatusRef: { current: { status: string; at: number } | null };
  jumpSeqRef: { current: number | null };
  jumpIsHitRef: { current: boolean };
  jumpHoldUntilRef: { current: number };
  liveLensRef: { current: { assistant: number; thinking: number } };
  openTurnsRef: { current: Set<string> };
  awayRef: { current: boolean };
  stickRef: { current: boolean };
  connRef: { current: TailConnection | null };
};

export function openTailConnection(opts: {
  sessionId: string;
  hostId?: string | null;
  token: string;
  /** Verdrahtung dieser App-Instanz (Hub-Stand). */
  frame: SessionFrame;
  refs: TailConnectionRefs;
  setEvents: (fn: (prev: NormalizedEvent[]) => NormalizedEvent[]) => void;
  setStatus: (s: string) => void;
  setLiveText: (fn: (p: LiveText) => LiveText) => void;
  setConn: (s: "connecting" | "live" | "reconnecting" | "closed") => void;
}): () => void {
  const sessionFrame = opts.frame;
  const { sessionId, hostId, token, refs, setEvents, setStatus, setLiveText, setConn } = opts;
  const base = window.location.origin;
  refs.connRef.current = connectTail({
    url: base,
    token,
    sessionId,
    hostId: remoteHost(hostId),
    // EPIC-P18 T18.6 (K2 with four tiles): one render per frame, not per
    // WS batch — a background tile at most every 100 ms. Four tiles at
    // 30 ev/s each re-rendered 120×/s and queued up behind each other.
    // BUG-0404: die Lücke steht als Systemzeile vor dem ersten angenommenen Ereignis;
    // der Flush in onEvents nimmt sie mit (gleiche Warteschlange).
    onGap: (gap) => {
      refs.pendingRef.current.push(tailGapEvent({ sessionId, ...gap }));
    },
    onEvents: (incoming) => {
      refs.pendingRef.current.push(...incoming);
      if (refs.flushRef.current !== null) return;
      const flush = () => {
        refs.flushRef.current = null;
        const batch = refs.pendingRef.current;
        refs.pendingRef.current = [];
        setEvents((prev) => {
          const merged = [...prev, ...batch];
          return tailWindow(merged, TAIL_ROWS, refs.floorSeqRef.current);
        });
        // BUG-0270: Status aus dem Strom, nicht erst aus dem 3s-Poll — sonst bleibt
        // die letzte Antwort im laufenden Zug und Übersicht/Nyx sagen „aktiv“.
        const hint = statusHintFromBatch(batch);
        if (hint !== null) {
          refs.wsStatusRef.current = { status: hint, at: Date.now() };
          setStatus(hint);
          const host = remoteHost(hostId);
          const hub = sessionFrame.getHubStatus();
          sessionFrame.publishHubStatus({
            sessions: hub.sessions.map((s) =>
              s.id === sessionId && remoteHost(s.hostId) === host
                ? { ...s, status: hint as typeof s.status }
                : s,
            ),
          });
        }
        // ADR-0083: der Block hat den Teiltext eingeholt — die Live-Blase verschwindet.
        const assistantBlocks = batch.filter((e) => e.type === "assistant");
        if (assistantBlocks.length) {
          // BUG-0208: die Nachricht ist fertig gestreamt — ihr Anfang wird vorgemerkt,
          // damit die Ansicht dorthin rueckt statt am Strom-Ende stehenzubleiben.
          // Eine Fundstelle, die gesucht oder gerade gelesen wird, hat Vorrang.
          const hitHolds =
            (refs.jumpSeqRef.current !== null && refs.jumpIsHitRef.current) ||
            Date.now() <= refs.jumpHoldUntilRef.current;
          // BUG-0467: Sprungziel ist nur der Anfang einer Nachricht — ihre späteren Abschnitte wachsen in dieselbe Zeile.
          const anfänge = refs.liveLensRef.current.assistant > 0 && !hitHolds ? messageStartsOf(refs.stromRef.current, batch) : [];
          if (anfänge.length) {
            refs.jumpIsHitRef.current = false;
            refs.jumpSeqRef.current = Math.min(...anfänge.map((e) => e.seq));
          }
          refs.liveLensRef.current.assistant = 0;
          setLiveText((p) => (p.assistant ? { ...p, assistant: "" } : p));
        }
        if (batch.some((e) => e.type === "thinking")) {
          refs.liveLensRef.current.thinking = 0;
          setLiveText((p) => (p.thinking ? { ...p, thinking: "" } : p));
        }
      };
      refs.flushRef.current = refs.activeRef.current
        ? requestAnimationFrame(flush)
        : -window.setTimeout(flush, BACKGROUND_FLUSH_MS);
    },
    // ADR-0083: echte Live-Frames — kohäriert am Adapter (≤ 150 ms), hier nur angesetzt.
    onFrames: (frames) => {
      // BUG-0207: Frames lassen den Chat wachsen, ohne dass ein Ereignis eintrifft.
      // Ein neu beginnender Strom holt das Mitrollen zurueck — aber nicht gegen einen
      // Leser, der sich bewusst weiter oben etwas ansieht.
      // BUG-0288: welche Teiltexte dazugehoeren, entscheidet die rein Funktion
      // `liveZuwachs` — dieselbe Regel, die im Test steht, nicht ein Handler-Detail.
      const wasStreaming = refs.openTurnsRef.current.size > 0;
      const zuwachs = liveZuwachs(frames, refs.openTurnsRef.current);
      refs.openTurnsRef.current = new Set(zuwachs.offen);
      refs.liveLensRef.current.assistant += zuwachs.assistant.length;
      refs.liveLensRef.current.thinking += zuwachs.thinking.length;
      if (!wasStreaming && zuwachs.offen.length > 0 && !refs.awayRef.current)
        refs.stickRef.current = true;
      if (zuwachs.assistant || zuwachs.thinking) {
        setLiveText((prev) => ({
          assistant: prev.assistant + zuwachs.assistant,
          thinking: prev.thinking + zuwachs.thinking,
        }));
      }
    },
    onState: setConn,
  });
  return () => {
    refs.connRef.current?.close();
    const pending = refs.flushRef.current;
    if (pending !== null) {
      if (pending < 0) clearTimeout(-pending);
      else cancelAnimationFrame(pending);
    }
    refs.flushRef.current = null;
  };
}
