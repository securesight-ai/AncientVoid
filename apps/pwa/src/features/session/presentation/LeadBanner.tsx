import { useState } from "preact/hooks";
import { remoteHost } from "../../../shared/session/host.ts";
import { Button } from "../../../shared/ui/index.ts";
import { sessionHash } from "../application/frame.ts";
import { useLeadMissing } from "../application/use-lead-check.ts";
import { useViewModel } from "./use-view-model.ts";
import { leadText } from "./lead-text.ts";
import { tSession } from "../i18n.ts";

/**
 * EPIC-P117 T117.15 (ADR-0155 §4): die Führung im Kopf der Session — führt, wechselt, abgegeben
 * (Ziel als Link) oder „Status unklar“ mit „Führung zurückholen“. Rückverweise Quelle ↔ Ziel sind
 * klickbar. Eine Session ohne Führungskette zeigt nichts.
 */
export function LeadBanner() {
  const { lead, record, session, api } = useViewModel();
  const host = remoteHost(session.hostId);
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
      <span>{leadText(lead, unclear)}</span>{" "}
      {lead.state === "moved" && lead.movedTo && !unclear && (
        <a href={sessionHash(lead.movedTo, host)} title={tSession("session.lead_open_target")} data-tip={tSession("session.lead_open_target")}>
          {tSession("session.lead_follower")}
        </a>
      )}
      {lead.state === "leading" && record.handoverFrom && (
        <a href={sessionHash(record.handoverFrom, host)} title={tSession("session.lead_open_source")} data-tip={tSession("session.lead_open_source")}>
          {tSession("session.lead_open_source")}
        </a>
      )}
      {unclear && (
        <Button disabled={busy} onClick={() => void reclaim()} class={busy ? "busy" : undefined}>
          {tSession("session.lead_reclaim")}
        </Button>
      )}
      {error && <div class="error">{error}</div>}
    </div>
  );
}
