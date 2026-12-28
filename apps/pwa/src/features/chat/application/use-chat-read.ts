import { useEffect, useRef, useState } from "preact/hooks";
import type { ChatReadAloudPort, ChatReadHandle } from "./ports.ts";

/**
 * Chat-Fassade WP4 — Vorlesen an der Antwort.
 *
 * Kein Autoplay: erst der Klick holt die Auskunft frisch und spielt. Eine zweite Antwort
 * stoppt die erste; ein Fehler bleibt an der Antwort stehen, die ihn ausgelöst hat, mit
 * ehrlichem Grund statt stiller Taste.
 */
type ChatReadPhase = "idle" | "loading" | "playing";

export interface ChatReadProblem {
  seq: number;
  reason: "unavailable" | "busy" | "failed";
  detail?: string;
}

export interface ChatReadView {
  activeSeq: number | null;
  phase: ChatReadPhase;
  truncated: boolean;
  problem: ChatReadProblem | null;
}

export interface ChatReadControl extends ChatReadView {
  toggle(seq: number, text: string): void;
  stop(): void;
}

export function useChatRead(port: ChatReadAloudPort): ChatReadControl {
  const [view, setView] = useState<ChatReadView>({ activeSeq: null, phase: "idle", truncated: false, problem: null });
  const handle = useRef<ChatReadHandle | null>(null);
  const run = useRef(0);
  useEffect(
    () => () => {
      run.current += 1;
      handle.current?.stop();
    },
    [],
  );

  const stop = (): void => {
    run.current += 1;
    handle.current?.stop();
    handle.current = null;
    setView({ activeSeq: null, phase: "idle", truncated: false, problem: null });
  };

  const toggle = (seq: number, text: string): void => {
    if (view.phase === "loading") return;
    if (view.activeSeq === seq && view.phase === "playing") {
      stop();
      return;
    }
    run.current += 1;
    handle.current?.stop();
    handle.current = null;
    const mine = run.current;
    setView({ activeSeq: seq, phase: "loading", truncated: false, problem: null });
    void port.status().then((status) => {
      if (run.current !== mine) return;
      if (!status.available) {
        setView({ activeSeq: null, phase: "idle", truncated: false, problem: { seq, reason: "unavailable" } });
        return;
      }
      handle.current = port.speak(text, (event) => {
        if (run.current !== mine) return;
        if (event.state === "loading") return;
        if (event.state === "playing") {
          setView({ activeSeq: seq, phase: "playing", truncated: event.truncated, problem: null });
          return;
        }
        if (event.state === "done") {
          handle.current = null;
          setView({ activeSeq: null, phase: "idle", truncated: false, problem: null });
          return;
        }
        handle.current = null;
        setView({
          activeSeq: null,
          phase: "idle",
          truncated: false,
          problem: { seq, reason: event.reason, ...(event.detail ? { detail: event.detail } : {}) },
        });
      });
    });
  };
  return { ...view, toggle, stop };
}
