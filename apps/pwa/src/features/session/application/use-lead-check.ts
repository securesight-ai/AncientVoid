import { useEffect, useState } from "preact/hooks";
import type { LeadView } from "../domain/lead.ts";
import { useBusyAction } from "./use-busy-action.ts";
import { useOnline } from "./use-online.ts";
import type { SessionAwareApi } from "./ports.ts";

/**
 * EPIC-P117 T117.15 (ADR-0155, Crashfälle „Führung“): ist das Ziel einer abgegebenen Führung noch
 * auffindbar? Fehlt es, ist der Stand „unklar“ — die Sperre bleibt, die Quelle kann zurückholen.
 * EPIC-P117 T117.21 (ADR-0155 §5): ohne Verbindung ist „nicht auffindbar“ nicht messbar — der letzte Stand bleibt;
 * online wird das Ziel neu geprüft.
 */
export function useLeadMissing(lead: LeadView, api: Pick<SessionAwareApi, "session">): boolean {
  const [missing, setMissing] = useState(false);
  const online = useOnline();
  const target = lead.state === "moved" ? lead.movedTo : null;
  useEffect(() => {
    let alive = true;
    if (!target) {
      setMissing(false);
      return;
    }
    if (!online) return;
    setMissing(false);
    api
      .session(target)
      .then(() => alive && setMissing(false))
      .catch(() => alive && setMissing(true));
    return () => {
      alive = false;
    };
  }, [api, target, online]);
  return missing;
}

/** „Führung zurückholen“ (ADR-0155 §4): `busy` während des Aufrufs, ein Fehlschlag steht als Text da. */
export function useLeadReclaim(api: Pick<SessionAwareApi, "handoverReclaim">, sessionId: string) {
  const { busy, error, run } = useBusyAction();
  const reclaim = (): Promise<boolean> => run(() => api.handoverReclaim(sessionId));
  return { busy, error, reclaim };
}
