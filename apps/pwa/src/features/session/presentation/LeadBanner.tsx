import { useState } from "preact/hooks";
import { fmtTime } from "../../../shared/i18n/format.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import { Button } from "../../../shared/ui/index.ts";
import { useSessionActions } from "../application/use-session-actions.ts";
import { useLeadMissing } from "../application/use-lead-check.ts";
import { useViewModel } from "./use-view-model.ts";
import { leadText } from "./lead-text.ts";
import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";


/**
 * EPIC-P117 T117.15 (ADR-0155 §4): die Führung im Kopf der Session — führt, wechselt, abgegeben
 * (Ziel als Link) oder „Status unklar“ mit „Führung zurückholen“. Rückverweise Quelle ↔ Ziel sind
 * klickbar. Eine Session ohne Führungskette zeigt nichts.
 * EPIC-P119 T119.5: auch eine einfache Übergabe („Übergeben…“, nur `handoverFrom`) zeigt hier nichts —
 * sie führt, ohne je eine Führung übergeben zu bekommen; der ↪-Verweis im Kopf genügt.
 * EPIC-P117 T117.21 (ADR-0155 §5): ohne Verbindung steht der letzte bekannte Stand mit seiner Zeit da, und das
 * Zurückholen ist wie jeder Versand gesperrt.
 */
export function LeadBanner() {
  const sessionFrame = useSessionFrame();
  const { lead, record, session, api, online, standVon } = useViewModel();
  const host = remoteHost(session.hostId);
  const missing = useLeadMissing(lead, api);
  const actions = useSessionActions(api);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (lead.state === "leading" && !lead.chain) return null;
  const unclear = missing || lead.unreadable > 0;
  const reclaim = async () => {
    setBusy(true);
    setError(null);
    try {
      await actions.reclaimLead(session.id);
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
        <a href={sessionFrame.sessionHash(lead.movedTo, host)} title={tSession("session.lead_open_target")} data-tip={tSession("session.lead_open_target")}>
          {tSession("session.lead_follower")}
        </a>
      )}
      {lead.state === "leading" && record.handoverFrom && (
        <a href={sessionFrame.sessionHash(record.handoverFrom, host)} title={tSession("session.lead_open_source")} data-tip={tSession("session.lead_open_source")}>
          {tSession("session.lead_open_source")}
        </a>
      )}
      {!online && (
        <span class="dim" data-testid="lead-offline">
          {standVon
            ? tSession("session.lead_saved_state_of", { time: fmtTime(standVon, { hour: "2-digit", minute: "2-digit", second: "2-digit" }) })
            : tSession("session.lead_offline_unknown")}
        </span>
      )}
      {unclear && (
        <Button disabled={busy || !online} onClick={() => void reclaim()} class={busy ? "busy" : undefined}>
          {tSession("session.lead_reclaim")}
        </Button>
      )}
      {error && <div class="error">{error}</div>}
    </div>
  );
}
