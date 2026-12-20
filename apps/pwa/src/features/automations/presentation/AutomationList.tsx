import type { AutomationInfo } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { outcomeLabel, REASON_LABEL, scheduleText, STATE_LABEL } from "../domain/labels.ts";
import { tAutomations } from "../i18n.ts";

interface Props {
  automations: AutomationInfo[] | null;
  selectedId: string | null;
  busy: boolean;
  offline: boolean;
  readError: string;
  onSelect: (id: string) => void;
  onPerform: (info: AutomationInfo, action: "run" | "enable") => void;
  onEdit: (info: AutomationInfo) => void;
}

export function AutomationList({ automations, selectedId, busy, offline, readError, onSelect, onPerform, onEdit }: Props) {
  return automations === null ? <div class="ui-empty">{offline && readError ? "Keine gespeicherte Projektion vorhanden." : "lade…"}</div>
        : automations.length === 0 ? <div class="ui-empty">{tAutomations("automations.none_yet")}</div>
        : <ul>{automations.map(info => <li key={info.definition.id}><div class={`swarm-row ${info.definition.id === selectedId ? "active" : ""}`}>
          <button type="button" class="automation-row-main" aria-pressed={info.definition.id === selectedId} onClick={() => onSelect(info.definition.id)}>
            <span class="swarm-row-title">{info.definition.label}</span><span class="swarm-pill" data-testid="automation-kind">{info.definition.target.kind === "session" ? "Cron-Job" : info.definition.target.kind === "swarm" ? "Service" : info.definition.target.kind === "loop" ? "Dark" : "Skript"}</span><span class="swarm-pill" data-enabled={String(info.definition.enabled)} data-testid="automation-state">{info.definition.enabled ? "aktiv" : "aus"}</span>
            <span class="swarm-row-meta">{scheduleText(info)} {tAutomations("automations.host_frag")} {info.definition.hostId}</span>
            <span class="swarm-row-meta">{tAutomations("automations.next_occurrence")} {info.nextOccurrences[0]?.local ?? "—"}</span>
            {info.lastOccurrence && <span class="swarm-row-meta">{tAutomations("automations.last ")} {STATE_LABEL[info.lastOccurrence.state]} {info.lastOccurrence.reason ? REASON_LABEL[info.lastOccurrence.reason] : ""} {info.lastOccurrence.outcome ? outcomeLabel(info.lastOccurrence.outcome) : ""}</span>}
          </button>
          <div class="automation-row-actions">
            <Button disabled={busy || offline} onClick={() => onPerform(info, "run")}>{tAutomations("automations.start_now")}</Button>
            <Button disabled={busy || offline} onClick={() => onPerform(info, "enable")}>{info.definition.enabled ? "Deaktivieren" : "Aktivieren"}</Button>
            <Button disabled={busy || offline} onClick={() => onEdit(info)}>{tAutomations("automations.edit")}</Button>
          </div>
        </div></li>)}</ul>;
}
