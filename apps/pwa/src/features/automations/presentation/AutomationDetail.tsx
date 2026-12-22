import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import type { AutomationHistoryEntry, AutomationInfo, SwarmStart } from "@ancientvoid/contracts";
import { outcomeLabel, REASON_LABEL, scheduleText, STATE_LABEL } from "../domain/labels.ts";
import { Button } from "../../../shared/ui/index.ts";
import { useAutomationsFrame } from "../application/frame-context.ts";
import { useAutomationsActions } from "../application/use-automations-actions.ts";
import { tAutomations } from "../i18n.ts";

export function AutomationDetail({ info, offline, cacheKey, host }: { info: AutomationInfo; offline: boolean; cacheKey: string; host: string | null }) {
  const hub = useAutomationsActions();
  const automationsFrame = useAutomationsFrame();
  const [history, setHistory] = useState<AutomationHistoryEntry[] | null>(null);
  /** Abrufzeitpunkt der angezeigten Einträge; gesetzt nur, solange sie aus der Offlinekopie stammen. */
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [error, setError] = useState("");
  const definition = info.definition;
  const [template, setTemplate] = useState<SwarmStart | null>(null);
  const [templateError, setTemplateError] = useState("");
  const [resolving, setResolving] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [resolveError, setResolveError] = useState("");
  const resolve = async (claimKey: string) => {
    setResolveError("");
    try {
      await hub.automationResolve(definition.id, claimKey, note.trim());
      setResolving(null); setNote("");
      setHistory(await hub.automationHistory(definition.id));
    } catch (err) { setResolveError(err instanceof Error ? err.message : "Aufgeben fehlgeschlagen"); }
  };
  useEffect(() => {
    let alive = true; setTemplate(null); setTemplateError("");
    if (definition.target.kind === "swarm" && !offline) void hub.automationTemplate(definition.id).then(value => { if (alive) setTemplate(value); }).catch(err => { if (alive) setTemplateError(String(err)); });
    return () => { alive = false; };
  }, [hub, definition.id, definition.generation, offline]);
  useEffect(() => {
    let alive = true;
    const cached = cacheKey ? automationsFrame.cache.read(cacheKey)?.histories.find(h => h.id === definition.id) : undefined;
    setHistory(cached?.entries ?? null); setCachedAt(cached?.at ?? null); setError("");
    if (offline) { if (!cached) setError("Für diesen Plan ist kein Offline-Verlauf gespeichert."); return; }
    void hub.automationHistory(definition.id).then(entries => {
      if (!alive) return;
      setHistory(entries); setCachedAt(null);
      const snapshot = automationsFrame.cache.read(cacheKey);
      if (snapshot) automationsFrame.cache.write(cacheKey, { ...snapshot, histories: [...snapshot.histories.filter(h => h.id !== definition.id), { id: definition.id, at: new Date().toISOString(), entries: entries.slice(0, 100) }] });
    }).catch(err => { if (alive) setError(err instanceof Error ? err.message : "Verlauf nicht lesbar"); });
    return () => { alive = false; };
  }, [hub, definition.id, definition.generation, info.lastOccurrence?.utc, info.lastOccurrence?.state, info.lastOccurrence?.outcome, offline, cacheKey]);
  const target = definition.target;
  return <div class="swarm-detail" data-testid="automation-detail">
    <h3>{definition.label}</h3>
    <p class="swarm-meta">{tAutomations("automations.schedule")} {scheduleText(info)} {tAutomations("automations.max_parallel_frag")} {definition.grant.maxParallel} {tAutomations("automations.catchup_frag")} {definition.grant.missedGraceMs / 60_000} {tAutomations("automations.minutes_approval_version")} {definition.generation}</p>
    <p class="swarm-meta">{tAutomations("automations.precheck")} {definition.precheckActionId ?? "keine"} {tAutomations("automations.deadline_open")} {definition.precheckDeadlineMs / 1000} s)</p>
    <p class="swarm-meta">{tAutomations("automations.target")} {target.kind === "session" ? `${target.harness}${target.model ? ` · ${target.model}` : ""} · ${target.workdir} · ${target.project}` : target.kind === "script" ? `Skript ${target.actionId} · ${target.project}` : target.kind === "loop" ? `Dark-Lauf ${target.loop} · ${target.target ?? "Ziel aus dem Ereignis"} · ${target.project}` : `Swarm-Vorlage ${target.templateId}`}</p>
    {templateError && <p role="alert">{templateError}</p>}
    {template && <div><p>{tAutomations("automations.frozen_frame")} {template.project} {tAutomations("automations.worker_frag")} {template.frame.adapters.join(", ")} {tAutomations("automations.at_most_frag")} {template.frame.maxParallel} {tAutomations("automations.parallel")}</p>{template.plan?.tasks.map(task => <details key={task.id}><summary>{task.title} · {task.adapter}{task.model ? ` · ${task.model}` : ""}</summary><pre>{task.prompt}</pre></details>)}</div>}
    {offline && target.kind === "swarm" && <p>{tAutomations("automations.swarm_frame_online")}</p>}
    <h4>{tAutomations("automations.next_occurrences")}</h4>
    <ul class="automation-occurrences" data-testid="automation-preview">{info.nextOccurrences.map(o => <li key={o.utc}>{o.local} ({o.utc})</li>)}</ul>
    {info.nextOccurrences.length === 0 && <p>{tAutomations("automations.no_occurrence")}</p>}
    <h4>{t("session.history")}</h4>
    {error && <div class="files-error" role="alert">{error}</div>}
    {cachedAt && history && <p data-testid="automation-history-asof">{tAutomations("automations.saved_history")} <time dateTime={cachedAt}>{new Date(cachedAt).toLocaleString("de-DE")}</time> {tAutomations("automations.at_most_100")}{offline ? "" : " — aktueller Abruf fehlgeschlagen"}.</p>}
    {!history && !error && <div class="ui-empty">{t("common.loading_short")}</div>}
    {history?.length === 0 && !error && <div class="ui-empty">{tAutomations("automations.no_runs")}</div>}
    {!!history?.length && <ul class="swarm-tasks" data-testid="automation-history">{history.map(entry => <li key={entry.claimKey} class="swarm-task">
      <div class="swarm-task-head"><span class="swarm-pill">{STATE_LABEL[entry.state] ?? entry.state}</span><span>{entry.occurrenceUtc}</span></div>
      <div class="swarm-task-meta">
        {entry.reason && <>{tAutomations("automations.reason")} {REASON_LABEL[entry.reason] ?? entry.reason} · </>}
        {entry.outcome && <>{tAutomations("automations.result")} {outcomeLabel(entry.outcome)} · </>}
        {entry.detail && <p>{entry.detail}</p>}
        {entry.missedThroughUtc && <p>{tAutomations("automations.missed_until")} {entry.missedThroughUtc}</p>}
        {entry.sessionId && <a href={automationsFrame.shell.sessionHash(entry.sessionId, automationsFrame.shell.remoteHost(host))}>{tAutomations("automations.session_arrow")}</a>}
        {entry.swarmId && <a href={`#/swarms?swarm=${encodeURIComponent(entry.swarmId)}${host ? `&host=${encodeURIComponent(host)}` : ""}`}>{tAutomations("automations.swarm_arrow")}</a>}
      </div>
      {/* ADR-0072: ohne Referenz gibt es keinen Abgleich — nur ein Mensch kann den Plan wieder freigeben. */}
      {entry.state === "unknown" && !entry.sessionId && !entry.swarmId && (resolving === entry.claimKey
        ? <form  onSubmit={e => { e.preventDefault(); void resolve(entry.claimKey); }}>
          <label>{tAutomations("automations.abandon_note")}<input value={note} maxLength={300} required onInput={e => setNote(e.currentTarget.value)} /></label>
          <Button type="submit" disabled={offline || !note.trim()}>{tAutomations("automations.close_abandoned")}</Button>
          <Button onClick={() => { setResolving(null); setNote(""); setResolveError(""); }}>{t("common.cancel")}</Button>
          {resolveError && <div class="files-error" role="alert">{resolveError}</div>}
        </form>
        : <Button disabled={offline} onClick={() => { setResolving(entry.claimKey); setNote(""); setResolveError(""); }}>{tAutomations("automations.abandon_ab")}</Button>)}
    </li>)}</ul>}
  </div>;
}
