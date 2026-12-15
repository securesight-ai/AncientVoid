import { type NormalizedEvent } from "../../../shared/session/ws.ts";
import type { RefObject } from "preact";

import { tailWindow } from "./last-prompt.ts";
import { TAIL_ROWS } from "./tail-constants.ts";
import type { SessionAwareApi } from "./ports.ts";

type Api = SessionAwareApi;
type OlderNote = "mehr" | "laden" | "ende" | "fehler";

export async function loadOlderEvents(opts: {
  api: Api;
  sessionId: string;
  events: NormalizedEvent[];
  tailRef: RefObject<HTMLDivElement | null>;
  floorSeqRef: { current: number };
  loadingOlderRef: { current: boolean };
  stickRef: { current: boolean };
  awayRef: { current: boolean };
  jumpHoldRef: { current: number | null };
  anchorRef: {
    current: { seq: number; floor: number; offset: number } | null;
  };
  setOlderNote: (n: OlderNote) => void;
  setEvents: (fn: (prev: NormalizedEvent[]) => NormalizedEvent[]) => void;
}): Promise<void> {
  const {
    api,
    sessionId,
    events,
    tailRef,
    floorSeqRef,
    loadingOlderRef,
    stickRef,
    awayRef,
    jumpHoldRef,
    anchorRef,
    setOlderNote,
    setEvents,
  } = opts;
  /** BUG-0211: der Schwanz des Hubs enthaelt alles, der Client hielt nur die letzten
   *  TAIL_ROWS — damit war der Anfang eines langen Chats nie erreichbar. Aeltere werden in
   *  Seiten geholt, solange der Leser nach oben will. */
  const firstSeq = floorSeqRef.current || events[0]?.seq || 0;
  if (firstSeq <= 1 || loadingOlderRef.current) return;
  loadingOlderRef.current = true;
  stickRef.current = false;
  awayRef.current = true;
  setOlderNote("laden");
  const el = tailRef.current;
  const box = el?.getBoundingClientRect();
  const row =
    box && el
      ? [...el.querySelectorAll<HTMLElement>("[data-seq]")].find(
          (node) => node.getBoundingClientRect().bottom > box.top,
        )
      : null;
  const anchor =
    el && row
      ? {
          seq: Number(row.getAttribute("data-seq")),
          offset:
            row.getBoundingClientRect().top - el.getBoundingClientRect().top,
        }
      : null;
  try {
    const after = Math.max(0, firstSeq - TAIL_ROWS - 1);
    const page = await api.events(sessionId, after, firstSeq - after - 1);
    const older = page
      .filter((e) => e.seq < firstSeq)
      .map((e) => ({
        ...e,
        sessionId,
        payload: (e.payload ?? {}) as Record<string, unknown>,
      }));
    if (older.length === 0) {
      setOlderNote("ende");
      return;
    }
    anchorRef.current = anchor ? { ...anchor, floor: older[0]!.seq } : null;
    floorSeqRef.current = older[0]!.seq;
    setEvents((prev) => {
      const merged = [...older, ...prev];
      // Ein Sprung zu einer Fundstelle darf das Ziel nicht selbst abschneiden:
      // das Fenster hängt unten am nachgeladenen Rand, bei einem Sprung wäre die
      // Fundstelle nach dem letzten Nachladen genau herausgefallen.
      if (jumpHoldRef.current !== null) return merged;
      return tailWindow(merged, TAIL_ROWS, floorSeqRef.current);
    });
    setOlderNote(
      older[0]!.seq <= 1 ? "ende" : ("mehr" as const),
    );
  } catch {
    setOlderNote("fehler");
  } finally {
    loadingOlderRef.current = false;
  }
}
