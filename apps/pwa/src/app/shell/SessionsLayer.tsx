import { useEffect, useState } from "preact/hooks";
import { SessionsModal } from "../../features/overview/presentation/SessionsModal.tsx";
import { getLastSession } from "../../shared/session/current.ts";
import { refreshHub } from "../hub-poll.ts";
import { onLayerOpen } from "../layers.ts";
import { pageHash } from "../route.ts";
import { tileNumbers } from "../tile-numbers.ts";
import { tileRefOf } from "../tile-ref.ts";
import { visibleTiles, type Workspace } from "../workspace/tiles.ts";
import { focusComposerSoon } from "./focus-composer.ts";
import { useHubStatus } from "./hub-status.ts";

type Session = ReturnType<typeof useHubStatus>["sessions"][number];

/**
 * EPIC-P128 T128.3: das Sessions-Modal über dem Arbeitsplatz. Es hängt hier und nicht in der Liste, weil die
 * eingeklappte Liste ihre Kinder ausblendet. `ws` fehlt ohne Kachelraster (Handy, niedriges Fenster).
 */
export function SessionsLayer({ ws, onOpen }: { ws?: Workspace; onOpen: (session: Session, opts?: { newTile?: boolean; seq?: number }) => void }) {
  const [open, setOpen] = useState(false);
  /** Gerade gewählte Session: sobald sie in einem Fenster steht, geht der Fokus in dessen Antwortfeld. */
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => onLayerOpen("sessions", () => setOpen(true)), []);
  useEffect(() => {
    if (!open) return;
    // Führt eine Karte woanders hin (Repo-Graph, Forge), liegt das Ziel unter dem Modal. Ein Fensterwechsel per Alt+1–4
    // schreibt die Adresse ohne dieses Ereignis und lässt das Modal offen.
    const close = () => setOpen(false);
    window.addEventListener("hashchange", close);
    return () => window.removeEventListener("hashchange", close);
  }, [open]);
  const tile = chosen !== null && ws ? tileNumbers(ws).get(chosen) : undefined;
  useEffect(() => {
    if (tile === undefined) return;
    setChosen(null);
    if (!matchMedia("(pointer: coarse)").matches) focusComposerSoon(tile);
  }, [tile]);
  // Läuft die Session im eigenen Fenster, taucht sie hier in keiner Kachel auf — dann verfällt der Wunsch.
  useEffect(() => {
    if (chosen === null) return;
    const timer = setTimeout(() => setChosen(null), 3_000);
    return () => clearTimeout(timer);
  }, [chosen]);
  if (!open) return null;
  return (
    <OpenSessions
      {...(ws ? { ws } : {})}
      onClose={() => setOpen(false)}
      onOpen={(session, opts) => {
        const ref = tileRefOf(session);
        setOpen(false);
        setChosen(`${ref.hostId ?? ""}:${ref.sessionId}`);
        onOpen(session, opts);
      }}
    />
  );
}

/** Eigene Komponente, damit der Hub-Stand nur bei offenem Modal mitläuft. */
function OpenSessions({ ws, onOpen, onClose }: { ws?: Workspace; onOpen: (session: Session, opts?: { newTile?: boolean; seq?: number }) => void; onClose: () => void }) {
  const hub = useHubStatus(0);
  // Gerade angelegte Sessions stünden sonst erst nach dem nächsten Takt im Raster.
  useEffect(() => void refreshHub(), []);
  const go = (page: "new" | "approvals") => {
    onClose();
    location.hash = pageHash(page);
  };
  return (
    <SessionsModal
      sessions={hub.sessions}
      hosts={hub.hosts}
      approvals={hub.approvals}
      pendingApprovals={hub.pendingApprovals}
      onOpenApprovals={() => go("approvals")}
      onNew={() => go("new")}
      lastSession={getLastSession()}
      {...(ws ? { tileNos: tileNumbers(ws) } : {})}
      targetNo={ws && visibleTiles(ws).length > 1 ? ws.focus + 1 : null}
      onOpen={(session, opts) => onOpen(session as Session, opts)}
      onClose={onClose}
    />
  );
}
