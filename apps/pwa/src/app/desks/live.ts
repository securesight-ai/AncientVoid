import { useEffect, useMemo, useState } from "preact/hooks";
import type { WindowRegistry } from "../windows/protocol.ts";
import { getOpenWindows, openPopout, useOpenWindows, type PopoutResult } from "../windows/windows.ts";
import type { Workspace } from "../workspace/tiles.ts";
import { deskNo, reserveDesk, sessionKey, sessionsElsewhere } from "./desks.ts";

/** Die anderen offenen Bildschirme nach dem Fensterregister. Der eigene steht nie darin: der Kanal hört sich nicht selbst. */
export function liveDesks(registry: WindowRegistry = getOpenWindows()): number[] {
  const numbers = Object.values(registry).flatMap((e) => (e.target.kind === "desk" && e.target.desk !== deskNo() ? [e.target.desk] : []));
  return [...new Set(numbers)].sort((a, b) => a - b);
}

export function useLiveDesks(): number[] {
  const key = liveDesks(useOpenWindows()).join(",");
  return useMemo(() => (key ? key.split(",").map(Number) : []), [key]);
}

const elsewhere = () => sessionsElsewhere(localStorage, liveDesks(), deskNo());

/** Auf welchem anderen Bildschirm die Session gerade zu sehen ist. */
export const deskOf = (ref: { sessionId: string; hostId?: string | null | undefined }): number | null => elsewhere().get(sessionKey(ref)) ?? null;

/** Dieselbe Auskunft für Karten; folgt dem Register und dem, was die anderen Bildschirme speichern. */
export function useSessionsElsewhere(): ReadonlyMap<string, number> {
  const live = useLiveDesks();
  const [, redraw] = useState(0);
  useEffect(() => {
    if (live.length === 0) return;
    const changed = (e: StorageEvent) => {
      if (e.key === null || e.key.startsWith("ancientvoid.workspace")) redraw((n) => n + 1);
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [live]);
  return live.length === 0 ? NOWHERE : elsewhere();
}
const NOWHERE: ReadonlyMap<string, number> = new Map();

/** Volle App in einem weiteren Browserfenster. Aus einem Klick oder Tastendruck aufrufen, sonst blockiert der Browser. */
export async function openNewDesk(from: Workspace): Promise<{ desk: number; result: PopoutResult }> {
  const desk = reserveDesk(localStorage, from, liveDesks(), Date.now());
  if (desk === null) return { desk: 0, result: "blocked" };
  return { desk, result: await openPopout({ kind: "desk", desk }) };
}

