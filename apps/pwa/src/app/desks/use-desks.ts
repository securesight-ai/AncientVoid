import { useEffect, useRef } from "preact/hooks";
import { tApp } from "../i18n.ts";
import { onLayerOpen } from "../layers.ts";
import type { WorkspaceLive } from "../use-workspace.ts";
import { announceWindow, postWindowMessage } from "../windows/windows.ts";
import { openInNewTile } from "../workspace/tiles.ts";
import { deskNo, giveAway, swapsAfter } from "./desks.ts";
import { liveDesks, openNewDesk } from "./live.ts";
import { sessionsElsewhere } from "./desks.ts";

const windowId = crypto.randomUUID();

/**
 * EPIC-P128 T128.17/T128.18: dieser Bildschirm meldet sich bei den anderen, tauscht Sessions mit ihnen und öffnet weitere.
 * Der Tausch hängt an der Änderung des Arbeitsplatzes, nicht am Klick: Liste, Modal, Suche und Link wirken gleich.
 */
export function useDesks(latest: WorkspaceLive, onBlocked: (retry: () => void) => void) {
  const { ws } = latest.current;
  const before = useRef(ws);
  useEffect(() => {
    const previous = before.current;
    before.current = ws;
    if (previous === ws) return;
    for (const swap of swapsAfter(previous, ws, sessionsElsewhere(localStorage, liveDesks(), deskNo()))) postWindowMessage({ type: "swap", id: windowId, ...swap });
  }, [ws]);

  useEffect(() => {
    const self = deskNo();
    if (self > 1) document.title = `${tApp("windows.desk_name", { n: self })} · ${document.title}`;
    return announceWindow(windowId, { kind: "desk", desk: self }, {
      message: (msg) => {
        if ((msg.type !== "swap" && msg.type !== "put") || msg.to !== self) return;
        const current = latest.current.ws;
        const next = msg.type === "swap" ? giveAway(current, msg.want, msg.give) : openInNewTile(current, msg.ref);
        if (next !== current) latest.current.changeWorkspace(next);
      },
    });
  }, []);

  const open = async (index?: number): Promise<void> => {
    const { desk, result } = await openNewDesk(latest.current.ws);
    if (result === "blocked") onBlocked(() => void open(index));
    else if (index !== undefined) moveTile(index, desk);
  };
  /** Die Kachel verschwindet hier erst, wenn der andere Bildschirm die Session zeigt und sie sich holt. */
  const moveTile = (index: number, desk: number) => {
    const ref = latest.current.ws.slots[index];
    if (ref) postWindowMessage({ type: "put", id: windowId, to: desk, ref });
  };
  useEffect(() => onLayerOpen("desk", () => void open()), []);
  return { openDesk: open, moveTile };
}
