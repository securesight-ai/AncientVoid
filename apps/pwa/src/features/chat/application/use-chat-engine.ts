import { useEffect, useRef, useState } from "preact/hooks";
import type { SttEngineStatus } from "@ancientvoid/contracts";
import { countsForOffer, offerWanted, percentOf, sizeInGb } from "../domain/engine-offer.ts";
import { tChat } from "../i18n.ts";
import type { ChatEnginePort, ChatSpeechCountPort } from "./ports.ts";

/**
 * ADR-0195 — die eigene Spracherkennung anbieten, wenn jemand spricht und sie fehlt.
 *
 * Der Hinweis erscheint nie beim Öffnen, sondern in dem Augenblick, in dem ein gesprochenes
 * Stück fertig ist: beim ersten Mal und danach jedes zehnte Mal. Er nennt den Grund, zeigt den
 * Fortschritt des Einrichtens und fragt nie, wenn der Rechner sie nicht kann.
 */

/** Was über der Eingabe steht: ein Text und höchstens ein Knopf dazu. */
export interface ChatEngineNote {
  text: string;
  action: string | null;
  run(): void;
}

/** Nach dem Auftrag holt die Fläche den Stand in diesem Abstand — ein Download dauert Minuten. */
export const OFFER_POLL_MS = 3_000;

export interface ChatEngineControl {
  note: ChatEngineNote | null;
  install(): void;
  dismiss(): void;
  /** Ein gesprochenes Stück ist fertig; der Zähler entscheidet über den nächsten Hinweis. */
  spoken(): void;
}

export function useChatEngine(engine: ChatEnginePort, counter: ChatSpeechCountPort): ChatEngineControl {
  const [note, setNote] = useState<ChatEngineNote | null>(null);
  /** Für diese Anzahl wurde schon abgesagt — derselbe Stand fragt nicht noch einmal. */
  const refused = useRef(0);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);

  function halt(): void {
    if (poll.current !== null) clearInterval(poll.current);
    poll.current = null;
  }

  /** Kein Rückmeldeweg oder ein Fehler beim Einrichten: ehrlich sagen, wie es steht, statt still zu verschwinden. */
  function fehlgeschlagen(): void {
    halt();
    setNote({ text: tChat("chat.engine_failed"), action: tChat("chat.engine_install"), run: install });
  }

  function install(): void {
    void engine.install().then((status) => { if (status) show(status); else fehlgeschlagen(); }, fehlgeschlagen);
  }

  /** Aus dem Stand der Text über der Eingabe; der Fortschritt bleibt, bis sie fertig ist. */
  function show(status: SttEngineStatus | null): void {
    if (!status) { halt(); setNote(null); return; }
    if (status.state === "installing") {
      if (poll.current === null) {
        poll.current = setInterval(() => { void engine.status().then(show, halt); }, OFFER_POLL_MS);
      }
      setNote({ text: tChat("chat.engine_installing", { engine: status.engine, percent: percentOf(status.doneBytes, status.totalBytes) }), action: null, run: () => undefined });
      return;
    }
    halt();
    if (status.state === "ready") { setNote(null); return; }
    if (status.state === "failed") { fehlgeschlagen(); return; }
    if (status.state === "missing") {
      setNote({
        text: tChat("chat.engine_offer", { engine: status.engine, size: sizeInGb(status.totalBytes) }),
        action: tChat("chat.engine_install"),
        run: install,
      });
      return;
    }
    setNote(null);
  }

  useEffect(() => halt, [engine, counter]);

  return {
    note,
    install,
    dismiss(): void {
      refused.current = counter.reads();
      // Ein abgelehntes Einrichten soll nicht weiterladen: sonst steht es später trotzdem auf dem Rechner.
      void engine.cancel().catch(() => undefined);
      halt();
      setNote(null);
    },
    spoken(): void {
      const uses = counter.bumps();
      // Erst die Zahl entscheiden lassen, dann den Grund nachsehen — ohne Anlass kein Hub-Ruf.
      if (!countsForOffer(uses, refused.current)) return;
      void engine.status().then((status) => { if (offerWanted(uses, status?.state, refused.current)) show(status); }, () => undefined);
    },
  };
}
