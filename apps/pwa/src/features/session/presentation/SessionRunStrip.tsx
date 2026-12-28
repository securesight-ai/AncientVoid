import { fmtDateTime } from "../../../shared/i18n/format.ts";
import { planCounts } from "@ancientvoid/contracts";
import { Fragment } from "preact";

import { Chip } from "../../../shared/ui/index.ts";
import { estimateText, formatMinutes } from "./run-progress-text.ts";
import { SessionPlanPanel } from "./SessionPlanPanel.tsx";
import { StatusLine } from "./StatusLine.tsx";
import { useLeadMissing } from "../application/use-lead-check.ts";
import { leadNote } from "./lead-text.ts";
import { useViewModel } from "./use-view-model.ts";
import { tSession } from "../i18n.ts";

export function SessionRunStrip() {
  const {
    fromCache, cached, online, firstNew, newCount, jumpTo,
    runOpen, setRunOpen, progress, plan, checkpoint, summary, statusLine, line, estimate, lead, api,
  } = useViewModel();
  // EPIC-P117 T117.15: eine gesperrte Session erklärt den Grund am Composer (ADR-0155 §4).
  const locked = leadNote(lead, useLeadMissing(lead, api));
  const planPercent = plan ? planCounts(plan.tasks).percent : null;
  const planShown = planPercent !== null;
  return (
    <>
      {fromCache && cached && (
        <div class="badge-stale offline-note">
          {tSession("session.saved_state_from")} {fmtDateTime(cached.at)}
          {online ? " — verbinde…" : " — offline"}
        </div>
      )}
      {!online && (
        <div class="badge-stale offline-note">{tSession("session.offline_draft_kept")}</div>
      )}
      {locked !== null && (
        <div class="badge-stale lead-note" data-testid="lead-note" role="status">
          {locked}
        </div>
      )}
      {/* EPIC-P119 T119.3: Sprung und Run-Leiste teilen sich eine Zeile — der Sprung steht rechts vom Kontext. */}
      <div class="run-strip-row">
        <div class="run-strip" data-open={runOpen ? "true" : "false"}>
          {(summary.length > 0 || progress !== null || planShown || !line.empty) && (
            <button
              type="button"
              class="run-summary"
              aria-expanded={runOpen}
              aria-controls={progress || planShown ? "run-details" : undefined}
              title={tSession("session.run_details_hint")}
              onClick={() => setRunOpen((v: boolean) => !v)}
            >
              {planPercent !== null && (
                <div class="run-bar">
                  <span style={`width: ${planPercent}%`} />
                </div>
              )}
              <span class="run-chips">
                {summary.map((chip: { text: string; level?: string; clip?: true }, idx: number) => (
                  <Fragment key={idx}>
                    {idx > 0 ? " · " : null}
                    <span class={`run-chip ${chip.level ?? ""} ${chip.clip ? "clip" : ""}`}>{chip.text}</span>
                  </Fragment>
                ))}
              </span>
              <span class="run-caret" aria-hidden="true">{runOpen ? "▾" : "▸"}</span>
            </button>
          )}
          {(progress || planShown) && (
            <div class="run-details" id="run-details">
              {progress && progress.percent === null && (
                <div class="run-progress dim">
                  {tSession("session.running_since")} {formatMinutes(progress.elapsedMs)}
                  {estimate?.sessionMedianMs != null
                    ? tSession("session.turn_median", {
                        med: formatMinutes(estimate.sessionMedianMs),
                        count: estimate.sessionTurns ?? 0,
                      })
                    : progress.medianTurnMs !== null
                      ? tSession("session.turn_median", {
                          med: formatMinutes(progress.medianTurnMs),
                          count: progress.turnCount,
                        })
                      : planShown ? "" : tSession("session.no_plan_suffix")}
                  {estimateText(estimate, progress.elapsedMs)
                    ? ` · ${estimateText(estimate, progress.elapsedMs)}`
                    : ""}
                </div>
              )}
              <SessionPlanPanel plan={plan} checkpoint={checkpoint} progress={progress} open={runOpen} onToggle={() => setRunOpen((v: boolean) => !v)} />
            </div>
          )}
          <StatusLine {...statusLine} />
        </div>
        {firstNew && (
          <Chip
            onClick={() => jumpTo("seit-letztem-besuch")}
            class="new-jump"
            aria-label={`${newCount} ${tSession("session.new_since_last_visit")}`}
            title={`${newCount} ${tSession("session.new_since_last_visit")}`}
          >
            ↓ {tSession("session.new_since_last_visit_short", { n: newCount })}
          </Chip>
        )}
      </div>
    </>
  );
}
