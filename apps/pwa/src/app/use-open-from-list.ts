import type { Dispatch, StateUpdater } from "preact/hooks";
import { rememberSession } from "../shared/session/current.ts";
import { remoteHost } from "../shared/session/host.ts";
import { sessionHash } from "./route.ts";
import { tileRefOf } from "./tile-ref.ts";
import type { RouteState } from "./use-hash-route.ts";
import { deskNo, isSessionTile, readDesk, sessionKey } from "./desks/desks.ts";
import { deskOf } from "./desks/live.ts";
import { forgetDetached, openAdditionalTile, openInFocusedTile, type Workspace } from "./workspace/tiles.ts";
import { focusWindowFor } from "./windows/windows.ts";

/** Opening a session fills the last selected tile; already detached sessions retain their explicit window.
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
    const plain = tileRefOf(session);
    // EPIC-P128 T128.18: liegt sie auf einem anderen Bildschirm, kommt sie mit ihrem Reiter; den Tausch löst use-desks.ts aus.
    const desk = deskOf(plain);
    const ref = desk === null || desk === deskNo() ? plain : readDesk(localStorage, desk).slots.find((t) => isSessionTile(t) && sessionKey(t) === sessionKey(plain)) ?? plain;
    // EPIC-P34 T34.10: läuft die Session in einem eigenen Fenster, kommt dieses nach vorn — kein zweiter Composer.
    if (focusWindowFor({ kind: "session", sessionId: ref.sessionId, ...(ref.hostId ? { hostId: ref.hostId } : {}) })) return;
    setRoute({ view: "tail", session });
    // Kein Fenster mehr da (geschlossen, abgestürzt): die Session gehört wieder in eine Kachel.
    const base = forgetDetached(ws, ref);
    // EPIC-P128 T128.9: das zuletzt gewählte Fenster ist das Ziel; eine schon offene Session tauscht den Platz.
    // BUG-0268: Strg/⌘-Klick (newTile) erzwingt die eigene Kachel — im
    // fixierten Raster wächst das Layout, statt die fokussierte Kachel zu ersetzen.
    changeWorkspace(opts?.newTile ? openAdditionalTile(base, ref) : openInFocusedTile(base, ref));
  };
}
