import type { Dispatch, StateUpdater } from "preact/hooks";
import { rememberSession } from "../shared/session/current.ts";
import { remoteHost } from "../shared/session/host.ts";
import { sessionHash } from "./route.ts";
import { tileRefOf } from "./tile-ref.ts";
import type { RouteState } from "./use-hash-route.ts";
import { focusOpenSession, forgetDetached, openAdditionalTile, openInNewTile, type Workspace } from "./workspace/tiles.ts";
import { focusWindowFor } from "./windows/windows.ts";

/** Opening a session adds a card; already detached sessions retain their explicit window.
 * `S` ist der Sitzungstyp der Route — main.tsx gibt ihn vor (`SessionRecord` steht nur
 * dort in der Baseline, neue Dateien unter app/ importieren shared/api.ts nicht). */
export function useOpenFromList<S extends { id: string; hostId?: string }>(deps: {
  /** Stand und Wege aus diesem Render — ein Ereignis sieht genau die Kacheln, die es gezeichnet hat. */
  ws: Workspace;
  changeWorkspace: (next: Workspace) => void;
  setRoute: Dispatch<StateUpdater<RouteState<S>>>;
}) {
  const { ws, changeWorkspace, setRoute } = deps;
  return (session: S, opts?: { newTile?: boolean; seq?: number; seqAt?: number }) => {
    // Mit Fundstelle: über die Adresse öffnen, damit die Sitzung **an der
    // Fundstelle** aufgeht (der Anker steckt in der Adresse, nicht in der Kachel).
    if (opts?.seq !== undefined) {
      rememberSession(tileRefOf(session));
      location.hash = sessionHash(session.id, remoteHost(session.hostId), opts.seq);
      return;
    }
    const ref = tileRefOf(session);
    // EPIC-P34 T34.10: läuft die Session in einem eigenen Fenster, kommt dieses nach vorn — kein zweiter Composer.
    if (focusWindowFor({ kind: "session", sessionId: ref.sessionId, ...(ref.hostId ? { hostId: ref.hostId } : {}) })) return;
    setRoute({ view: "tail", session });
    // Kein Fenster mehr da (geschlossen, abgestürzt): die Session gehört wieder in eine Kachel.
    const base = forgetDetached(ws, ref);
    // Schon offen in einer Kachel → nur hinspringen, keine zweite Karte.
    const focused = focusOpenSession(base, ref);
    // BUG-0268: Strg/⌘-Klick (newTile) erzwingt die eigene Kachel — im
    // fixierten Raster wächst das Layout, statt die fokussierte Kachel zu ersetzen.
    changeWorkspace(focused ?? (opts?.newTile ? openAdditionalTile(base, ref) : openInNewTile(base, ref)));
  };
}
