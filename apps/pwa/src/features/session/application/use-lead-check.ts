import { useEffect, useState } from "preact/hooks";
import type { LeadView } from "../domain/lead.ts";
import type { SessionAwareApi } from "./ports.ts";

/**
 * EPIC-P117 T117.15 (ADR-0155, Crashfälle „Führung“): ist das Ziel einer abgegebenen Führung noch
 * auffindbar? Fehlt es, ist der Stand „unklar“ — die Sperre bleibt, die Quelle kann zurückholen.
 */
export function useLeadMissing(lead: LeadView, api: Pick<SessionAwareApi, "session">): boolean {
  const [missing, setMissing] = useState(false);
  const target = lead.state === "moved" ? lead.movedTo : null;
  useEffect(() => {
    let alive = true;
    setMissing(false);
    if (!target) return;
    api
      .session(target)
      .then(() => alive && setMissing(false))
      .catch(() => alive && setMissing(true));
    return () => {
      alive = false;
    };
  }, [api, target]);
  return missing;
}
