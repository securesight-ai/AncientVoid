import { fmtDateTime } from "../../../shared/i18n/format.ts";
import { Chip } from "../../../shared/ui/index.ts";
import { useLeadMissing } from "../application/use-lead-check.ts";
import { tSession } from "../i18n.ts";
import { leadNote } from "./lead-text.ts";
import { useViewModel } from "./use-view-model.ts";

/** Seltene Hinweise unter dem Kopf: gespeicherter Stand, ohne Verbindung, gesperrte Session. */
export function SessionNotes() {
  const { fromCache, cached, online, lead, api } = useViewModel();
  // EPIC-P117 T117.15: eine gesperrte Session erklärt den Grund am Composer (ADR-0155 §4).
  const locked = leadNote(lead, useLeadMissing(lead, api));
  return (
    <>
      {fromCache && cached && (
        <div class="badge-stale offline-note">
          {tSession("session.saved_state_from")} {fmtDateTime(cached.at)}
          {online ? " — verbinde…" : " — offline"}
        </div>
      )}
      {!online && <div class="badge-stale offline-note">{tSession("session.offline_draft_kept")}</div>}
      {locked !== null && <div class="badge-stale lead-note" data-testid="lead-note" role="status">{locked}</div>}
    </>
  );
}

/** „12 neu“: schwebt unten über dem Gespräch, wie in jedem Messenger. */
export function NewSinceVisit() {
  const { firstNew, newCount, jumpTo } = useViewModel();
  if (!firstNew) return null;
  const label = `${newCount} ${tSession("session.new_since_last_visit")}`;
  return (
    <Chip onClick={() => jumpTo("seit-letztem-besuch")} class="new-jump" aria-label={label} title={label}>
      ↑ {tSession("session.new_since_last_visit_short", { n: newCount })}
    </Chip>
  );
}
