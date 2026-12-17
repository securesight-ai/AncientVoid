import { useState } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import { useLeadMissing } from "../application/use-lead-check.ts";
import { useViewModel } from "./use-view-model.ts";
import { leadText } from "./lead-text.ts";
import { tSession } from "../i18n.ts";

/**
 * EPIC-P117 T117.15 (ADR-0155 §4): die Führung im Kopf der Session — führt, wechselt, abgegeben
 * oder „Status unklar“ mit „Führung zurückholen“. Eine Session ohne Führungskette zeigt nichts.
 */
export function LeadBanner() {
  const { lead, session, api } = useViewModel();
  const missing = useLeadMissing(lead, api);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (lead.state === "leading" && !lead.linked) return null;
  const unclear = missing || lead.unreadable > 0;
  const reclaim = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.handoverReclaim(session.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="lead-banner" data-testid="lead-banner" role="status">
      <span>{leadText(lead, unclear)}</span>
      {unclear && (
        <Button disabled={busy} onClick={() => void reclaim()} class={busy ? "busy" : undefined}>
          {tSession("session.lead_reclaim")}
        </Button>
      )}
      {error && <div class="error">{error}</div>}
    </div>
  );
}
