import type { AutomationInfo } from "@ancientvoid/contracts";
import { Button, EmptyState } from "../../../shared/ui/index.ts";
import { outcomeLabel, REASON_LABEL, STATE_LABEL } from "../domain/labels.ts";
import { occurrenceText, scheduleText } from "../application/schedule-text.ts";
import { groupAutomations, needsAttention, runTone } from "../domain/overview.ts";
import { tAutomations, type AutomationsI18nKey } from "../i18n.ts";

interface Props {
  automations: AutomationInfo[] | null;
  selectedId: string | null;
  busy: boolean;
  offline: boolean;
  readError: string;
  onSelect: (id: string) => void;
  onPerform: (info: AutomationInfo, action: "run" | "enable") => void;
  onEdit: (info: AutomationInfo) => void;
  onExample: () => void;
}

const GROUPS: [keyof ReturnType<typeof groupAutomations>, AutomationsI18nKey][] = [
  ["attention", "automations.group_attention"],
  ["scheduled", "automations.group_scheduled"],
  ["paused", "automations.group_paused"],
];
const KIND = { session: "Cron-Job", swarm: "Service", loop: "Dark", script: "Skript" } as const;

type RunText = { state: string; reason?: string | null | undefined; outcome?: string | null | undefined };
const runText = (run: RunText) => [run.outcome ? outcomeLabel(run.outcome) : STATE_LABEL[run.state], run.reason ? REASON_LABEL[run.reason] : ""].filter(Boolean).join(", ");

function targetName({ definition: { target } }: AutomationInfo): string {
  switch (target.kind) {
    case "session": return [target.harness, target.model].filter(Boolean).join(" · ");
    case "script": return target.actionId;
    case "loop": return target.loop;
    case "swarm": return target.templateId;
  }
}

/** Nur ein aktiver Plan verspricht einen Start (AC-P128-6). */
function NextStart({ info }: { info: AutomationInfo }) {
  const { enabled, schedule } = info.definition;
  const next = info.nextOccurrences[0];
  if (!enabled) return <span class="swarm-row-meta automation-next" data-testid="automation-next">{tAutomations("automations.paused_no_start")}</span>;
  if (schedule.kind === "event") return <span class="swarm-row-meta automation-next" data-testid="automation-next">{tAutomations("automations.waits_for_event")}</span>;
  return next ? <span class="swarm-row-meta automation-next" data-testid="automation-next">{tAutomations("automations.next_occurrence")} <time dateTime={next.utc}>{occurrenceText(next.utc, schedule.timezone)}</time></span> : null;
}

/** Die letzten sieben Läufe als Leiste; der Text für Screenreader sagt dasselbe. */
function RunTrack({ runs }: { runs: NonNullable<AutomationInfo["recent"]> }) {
  if (runs.length === 0) return null;
  return <span class="automation-track" role="img" data-testid="automation-track" aria-label={tAutomations("automations.last_runs", { list: runs.map(runText).join("; ") })}>
    {runs.map((run) => <i key={run.utc} data-tone={runTone(run)} title={runText(run)} />)}
  </span>;
}

export function AutomationList({ automations, selectedId, busy, offline, readError, onSelect, onPerform, onEdit, onExample }: Props) {
  if (automations === null) return <div class="ui-empty">{offline && readError ? "Keine gespeicherte Projektion vorhanden." : "lade…"}</div>;
  if (automations.length === 0) return <EmptyState icon={<span class="brand-cube brand-cube--large" />} text={tAutomations("automations.none_yet")} action={
    <div class="automation-example" data-testid="automation-example">
      <p><strong>{tAutomations("automations.example_label")}</strong> {tAutomations("automations.example_schedule")}</p>
      <p>{tAutomations("automations.example_inactive")}</p>
      <Button disabled={offline} onClick={onExample}>{tAutomations("automations.example_use")}</Button>
    </div>} />;
  const groups = groupAutomations(automations);
  const now = Date.now();
  const day = 86_400_000;
  const starts = automations.filter(a => a.definition.enabled).flatMap(({ definition, nextOccurrences }) =>
    nextOccurrences.map(({ utc }) => ({ definition, utc, offset: Date.parse(utc) - now })))
    .filter(s => s.offset >= 0 && s.offset < day).sort((a, b) => a.offset - b.offset);
  return <>
    <section class="auto-day" data-testid="automation-day">
      <strong>{tAutomations("automations.next_day")} · {starts.length}</strong>
      <div aria-hidden="true">{starts.map(({ definition, offset, utc }) =>
        <i key={definition.id + utc} data-kind={definition.target.kind} style={`left: ${100 * offset / day}%`} />)}</div>
      {starts.map(({ definition, utc }) => <button type="button" key={definition.id + utc} onClick={() => onSelect(definition.id)}>
        <time dateTime={utc}>{new Date(utc).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time> · {KIND[definition.target.kind]} · {definition.label}
      </button>)}
    </section>
    {GROUPS.filter(([name]) => groups[name].length > 0).map(([name, title]) => <section key={name} class="automation-group" data-group={name}>
    <h4>{tAutomations(title)}</h4>
    <ul>{groups[name].map(info => <li key={info.definition.id}><div class={`swarm-row ${info.definition.id === selectedId ? "active" : ""}`}>
      <button type="button" class="automation-row-main" aria-pressed={info.definition.id === selectedId} onClick={() => onSelect(info.definition.id)}>
        <span class="swarm-row-title">{info.definition.label}</span><span class="swarm-pill" data-testid="automation-kind">{KIND[info.definition.target.kind]}</span><span class="swarm-pill" data-enabled={String(info.definition.enabled)} data-testid="automation-state">{info.definition.enabled ? "aktiv" : "aus"}</span>
        {info.lastOccurrence?.state === "unknown" && <strong>{tAutomations("automations.check")}</strong>}
        <NextStart info={info} />
        <span class="swarm-row-meta">{targetName(info)} · {scheduleText(info)} {tAutomations("automations.host_frag")} {info.definition.hostId}</span>
        {info.lastOccurrence && <span class="swarm-row-meta" data-attention={needsAttention(info) || undefined}>{tAutomations("automations.last ")} {runText(info.lastOccurrence)}</span>}
        <RunTrack runs={info.recent ?? []} />
      </button>
      <div class="automation-row-actions">
        <Button disabled={busy || offline} onClick={() => onPerform(info, "run")}>{tAutomations("automations.start_now")}</Button>
        <Button aria-pressed={info.definition.enabled} disabled={busy || offline} onClick={() => onPerform(info, "enable")}>{info.definition.enabled ? "Deaktivieren" : "Aktivieren"}</Button>
        <Button disabled={busy || offline} onClick={() => onEdit(info)}>{tAutomations("automations.edit")}</Button>
      </div>
    </div></li>)}</ul>
  </section>)}</>;
}
