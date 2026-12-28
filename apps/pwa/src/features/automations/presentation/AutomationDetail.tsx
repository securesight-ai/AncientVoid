import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import type { AutomationInfo } from "@ancientvoid/contracts";
import { outcomeLabel, REASON_LABEL, STATE_LABEL } from "../domain/labels.ts";
import { occurrenceText, scheduleText } from "../application/schedule-text.ts";
import { canRepeat } from "../domain/overview.ts";
import { Button } from "../../../shared/ui/index.ts";
import { useAutomationsFrame } from "../application/frame-context.ts";
import { useAutomationDetail } from "../application/use-automation-detail.ts";
import { tAutomations } from "../i18n.ts";

export function AutomationDetail({ info, offline, cacheKey, host, busy, onRepeat, onDelete }: { info: AutomationInfo; offline: boolean; cacheKey: string; host: string | null; busy: boolean; onRepeat: () => void; onDelete: () => void }) {
  const automationsFrame = useAutomationsFrame();
  const { history, cachedAt, error, template, templateError, resolveError, clearResolveError, resolve } = useAutomationDetail(info, offline, cacheKey);
  const definition = info.definition;
  const [resolving, setResolving] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [repeating, setRepeating] = useState<string | null>(null);
  /** Die ID, für die gerade gefragt wird — ein Wechsel der Auswahl bestätigt nichts Fremdes. */
  const [deleting, setDeleting] = useState<string | null>(null);
  const when = (utc: string) => <time dateTime={utc} title={utc}>{occurrenceText(utc, definition.schedule.timezone)}</time>;
  const target = definition.target;
  return <div class="swarm-detail" data-testid="automation-detail">
    <h3>{definition.label}</h3>
    <p class="swarm-meta">{tAutomations("automations.schedule")} {scheduleText(info)} {tAutomations("automations.max_parallel_frag")} {definition.grant.maxParallel} {tAutomations("automations.catchup_frag")} {definition.grant.missedGraceMs / 60_000} {tAutomations("automations.minutes_approval_version")} {definition.generation}</p>
    <p class="swarm-meta">{tAutomations("automations.precheck")} {definition.precheckActionId ?? "keine"} {tAutomations("automations.deadline_open")} {definition.precheckDeadlineMs / 1000} s)</p>
    <p class="swarm-meta">{tAutomations("automations.target")} {target.kind === "session" ? `${target.harness}${target.model ? ` · ${target.model}` : ""} · ${target.workdir} · ${target.project}` : target.kind === "script" ? `Skript ${target.actionId} · ${target.project}` : target.kind === "loop" ? `Dark-Lauf ${target.loop} · ${target.target ?? "Ziel aus dem Ereignis"} · ${target.project}` : `Swarm-Vorlage ${target.templateId}`}</p>
    {templateError && <p role="alert">{templateError}</p>}
    {template && <div><p>{tAutomations("automations.frozen_frame")} {template.project} {tAutomations("automations.worker_frag")} {template.frame.adapters.join(", ")} {tAutomations("automations.at_most_frag")} {template.frame.maxParallel} {tAutomations("automations.parallel")}</p>{template.plan?.tasks.map(task => <details key={task.id}><summary>{task.title} · {task.adapter}{task.model ? ` · ${task.model}` : ""}</summary><pre>{task.prompt}</pre></details>)}</div>}
    {offline && target.kind === "swarm" && <p>{tAutomations("automations.swarm_frame_online")}</p>}
    <h4>{tAutomations(definition.enabled ? "automations.next_occurrences" : "automations.paused_title")}</h4>
    {!definition.enabled && <p data-testid="automation-paused">{tAutomations("automations.paused_preview")}</p>}
    <ul class="automation-occurrences" data-testid="automation-preview">{info.nextOccurrences.map(o => <li key={o.utc}>{when(o.utc)}</li>)}</ul>
    {info.nextOccurrences.length === 0 && <p>{tAutomations("automations.no_occurrence")}</p>}
    <h4>{t("session.history")}</h4>
    {error && <div class="files-error" role="alert">{error}</div>}
    {cachedAt && history && <p data-testid="automation-history-asof">{tAutomations("automations.saved_history")} <time dateTime={cachedAt}>{new Date(cachedAt).toLocaleString("de-DE")}</time> {tAutomations("automations.at_most_100")}{offline ? "" : " — aktueller Abruf fehlgeschlagen"}.</p>}
    {!history && !error && <div class="ui-empty">{t("common.loading_short")}</div>}
    {history?.length === 0 && !error && <div class="ui-empty">{tAutomations("automations.no_runs")}</div>}
    {!!history?.length && <ul class="swarm-tasks" data-testid="automation-history">{history.map(entry => <li key={entry.claimKey} class="swarm-task">
      <div class="swarm-task-head"><span class="swarm-pill">{STATE_LABEL[entry.state] ?? entry.state}</span>{when(entry.occurrenceUtc)}</div>
      <div class="swarm-task-meta">
        {entry.reason && <>{tAutomations("automations.reason")} {REASON_LABEL[entry.reason] ?? entry.reason} · </>}
        {entry.outcome && <>{tAutomations("automations.result")} {outcomeLabel(entry.outcome)} · </>}
        {entry.detail && <p>{entry.detail}</p>}
        {entry.missedThroughUtc && <p>{tAutomations("automations.missed_until")} {when(entry.missedThroughUtc)}</p>}
        {entry.sessionId && <a href={automationsFrame.shell.sessionHash(entry.sessionId, automationsFrame.shell.remoteHost(host))}>{tAutomations("automations.session_arrow")}</a>}
        {entry.swarmId && <a href={`#/swarms?swarm=${encodeURIComponent(entry.swarmId)}${host ? `&host=${encodeURIComponent(host)}` : ""}`}>{tAutomations("automations.swarm_arrow")}</a>}
      </div>
      {canRepeat(entry) && (repeating === entry.claimKey
        ? <div class="automation-repeat" role="group" aria-label={tAutomations("automations.repeat")}>
          <p>{tAutomations("automations.repeat_confirm", { version: definition.generation })}</p>
          <Button variant="primary" disabled={offline || busy} onClick={() => { setRepeating(null); onRepeat(); }}>{tAutomations("automations.repeat_start")}</Button>
          <Button onClick={() => setRepeating(null)}>{t("common.cancel")}</Button>
        </div>
        : <Button size="sm" disabled={offline || busy} onClick={() => setRepeating(entry.claimKey)}>{tAutomations("automations.repeat_ellipsis")}</Button>)}
      {/* ADR-0072: ohne Referenz gibt es keinen Abgleich — nur ein Mensch kann den Plan wieder freigeben. */}
      {entry.state === "unknown" && !entry.sessionId && !entry.swarmId && (resolving === entry.claimKey
        ? <form  onSubmit={e => { e.preventDefault(); void resolve(entry.claimKey, note, () => { setResolving(null); setNote(""); }); }}>
          <label>{tAutomations("automations.abandon_note")}<input value={note} maxLength={300} required onInput={e => setNote(e.currentTarget.value)} /></label>
          <Button type="submit" disabled={offline || !note.trim()}>{tAutomations("automations.close_abandoned")}</Button>
          <Button onClick={() => { setResolving(null); setNote(""); clearResolveError(); }}>{t("common.cancel")}</Button>
          {resolveError && <div class="files-error" role="alert">{resolveError}</div>}
        </form>
        : <Button disabled={offline} onClick={() => { setResolving(entry.claimKey); setNote(""); clearResolveError(); }}>{tAutomations("automations.abandon_ab")}</Button>)}
    </li>)}</ul>}
    {deleting === definition.id
      ? <div class="automation-repeat" role="group" aria-label={tAutomations("automations.delete")}>
        <p>{tAutomations("automations.delete_confirm", { label: definition.label })}</p>
        <Button variant="danger" disabled={offline || busy} onClick={() => { setDeleting(null); onDelete(); }}>{tAutomations("automations.delete_now")}</Button>
        <Button onClick={() => setDeleting(null)}>{t("common.cancel")}</Button>
      </div>
      : <Button size="sm" disabled={offline || busy} onClick={() => setDeleting(definition.id)}>{tAutomations("automations.delete_ellipsis")}</Button>}
  </div>;
}
