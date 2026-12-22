import { useEffect, useState } from "preact/hooks";
import type { PcState } from "../domain/session-dto.ts";
import type { SessionAwareApi } from "./ports.ts";

const CLOSED: PcState = { open: false };

/** Ob die Sitzung am PC offen ist — alle 10 s gelesen; „geschlossen“ muss dreimal in Folge gelten (BUG-0049). */
export function usePcState(api: SessionAwareApi, sessionId: string | null): PcState {
  const [sample, setSample] = useState<{ api: SessionAwareApi; sessionId: string; pc: PcState } | null>(null);
  useEffect(() => {
    if (!sessionId) return;
    let alive = true;
    let closedInARow = 0;
    const load = () =>
      api
        .sessionPc(sessionId)
        .then((state) => {
          if (!alive) return;
          // BUG-0049: "closed" has to hold for three reads before the notice goes — one empty read
          // (a slow `claude agents`) must not make it blink and push the layout.
          closedInARow = state.open ? 0 : closedInARow + 1;
          if (!state.open && closedInARow < 3) return;
          setSample((prev) => (
            prev?.api === api && prev.sessionId === sessionId && prev.pc.open === state.open &&
              prev.pc.name === state.name && prev.pc.kind === state.kind && prev.pc.nativeSessionId === state.nativeSessionId
              ? prev
              : { api, sessionId, pc: state }
          ));
        })
        .catch(() => undefined); // ein Fehlschlag lässt den Hinweis stehen (BUG-0045)
    void load();
    const timer = setInterval(load, 10_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [sessionId, api]);
  return sample?.api === api && sample.sessionId === sessionId ? sample.pc : CLOSED;
}
