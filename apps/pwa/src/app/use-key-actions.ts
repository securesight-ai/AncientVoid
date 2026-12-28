import { useEffect, useRef } from "preact/hooks";
import { getHere } from "./command-context.ts";
import { tApp } from "./i18n.ts";
import { openLayer } from "./layers.ts";
import { nextWaiting, waitingRefs } from "./next-question.ts";
import { pageHash } from "./route.ts";
import { focusComposerSoon, focusRequestSoon } from "./shell/focus-composer.ts";
import { getHubStatus } from "./shell/hub-status.ts";
import { flashNote } from "./shortcut-hint.ts";
import { registerShortcut } from "./shortcut-registry.ts";
import { remoteHost } from "../shared/session/host.ts";
import { canDetach } from "./windows/DetachButton.tsx";
import { tileNumbers } from "./tile-numbers.ts";
import type { WorkspaceLive } from "./use-workspace.ts";

type Session = ReturnType<typeof getHubStatus>["sessions"][number];

/** EPIC-P128 T128.12: die Kürzel, die von überall wirken. `openSession` ist derselbe Weg wie ein Klick in der Liste. */
export function useKeyActions(deps: { wide: boolean; latest: WorkspaceLive; openSession: (session: Session) => void; toggleList: () => void }) {
  const now = useRef(deps);
  now.current = deps;
  useEffect(() => {
    // Über einem offenen Dialog gibt es kein Antwortfeld zu erreichen; dann verpufft die Taste.
    const behindDialog = () => document.querySelector('[role="dialog"][aria-modal="true"]') !== null;
    const tile = () => (now.current.wide ? now.current.latest.current.ws.focus + 1 : null);
    const nextQuestion = () => {
      if (behindDialog()) return;
      const hub = getHubStatus();
      const here = getHere();
      const refs = waitingRefs(hub.approvals, hub.sessions, remoteHost);
      const target = nextWaiting(refs, here.sessionId ? { sessionId: here.sessionId, hostId: remoteHost(here.hostId) } : null);
      const session = target && hub.sessions.find((s) => s.id === target.sessionId && remoteHost(s.hostId) === target.hostId);
      if (!target || !session) return flashNote(tApp("app.key_no_question"));
      now.current.openSession(session);
      // Der neue Stand der Kacheln steht erst nach dem Zeichnen fest.
      setTimeout(() => {
        const ws = now.current.latest.current.ws;
        focusRequestSoon(now.current.wide ? tileNumbers(ws).get(`${target.hostId ?? ""}:${target.sessionId}`) ?? ws.focus + 1 : null);
      }, 0);
    };
    const run: Record<string, () => void | boolean> = {
      "sessions.open": () => openLayer("sessions"),
      "approvals.next": nextQuestion,
      "composer.focus": () => { if (!behindDialog()) focusComposerSoon(tile()); },
      "view.new": () => { location.hash = pageHash("new"); },
      "view.terminal": () => { location.hash = pageHash("terminal"); },
      "view.vault": () => { location.hash = pageHash("vault"); },
      // Ohne Liste daneben bzw. unter 1280 px gibt es nichts zu tun: die Taste bleibt beim Browser.
      "list.toggle": () => (now.current.wide ? now.current.toggleList() : false),
      "desk.open": () => (canDetach() ? openLayer("desk") : false),
    };
    const offs = Object.entries(run).map(([id, act]) => registerShortcut(id, (e) => {
      if (act() !== false) e.preventDefault();
    }));
    return () => {
      for (const off of offs) off();
    };
  }, []);
}
