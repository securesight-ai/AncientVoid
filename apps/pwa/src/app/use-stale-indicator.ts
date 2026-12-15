import { useEffect, useState } from "preact/hooks";
import { subscribeFreshness } from "../shared/session/freshness.ts";
import { noteHubContact } from "./token-gate.ts";

/** Stand der Daten: `null` = frisch, sonst der Zeitpunkt, von dem der Cache stammt
 * (Kachel-Badge in main.tsx). */
export function useStaleIndicator(): Date | null {
  const [staleAt, setStaleAt] = useState<Date | null>(null);
  useEffect(() => {
    // BUG: die Meldung verschwand nur beim „online”-Event des Browsers. Netz an,
    // Hub aber unreachable (unterwegs/Tailnet zu) → Cache-Badge erscheint; kam der
    // Hub zurück, flossen frische Daten, die Meldung blieb trotzdem stehen. Eine
    // erfolgreiche Antwort ohne Cache-Marker (api.ts) löscht sie jetzt ebenfalls.
    const offFreshness = subscribeFreshness((next) => {
      if (next.kind === "stale") {
        const at = new Date(next.cachedAt);
        setStaleAt(Number.isNaN(at.getTime()) ? new Date() : at);
        return;
      }
      setStaleAt(null);
      // EPIC-P57 T57.9 / K10: wann dieses Gerät den Hub zuletzt live erreicht hat — das Token-Gate nennt es bei „nicht erreichbar“.
      noteHubContact();
    });
    const onOnline = () => setStaleAt(null);
    window.addEventListener("online", onOnline);
    return () => {
      offFreshness();
      window.removeEventListener("online", onOnline);
    };
  }, []);
  return staleAt;
}
