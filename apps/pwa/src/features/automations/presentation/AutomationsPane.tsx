import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import type { AutomationInfo } from "@ancientvoid/contracts";
import { AutomationForm } from "./AutomationForm.tsx";
import { AutomationDetail } from "./AutomationDetail.tsx";
import { ExternalJobsSection } from "./ExternalJobsSection.tsx";
import { AutomationList } from "./AutomationList.tsx";
import { TempSessionCard } from "./TempSessionCard.tsx";
import { useAutomationsWorkspace, useHostClient } from "../application/use-automations-workspace.ts";
import { ClientContext, useHubStatus } from "../application/frame-context.ts";
import { Button } from "../../../shared/ui/index.ts";
import { tAutomations } from "../i18n.ts";

export function AutomationsPane() {
  const [host, setHost] = useState<string | null>(null);
  const { hosts } = useHubStatus();
  const hostClient = useHostClient(host);
  return <div class="automation-workspace">
    <label>{tAutomations("automations.execution_host")}<select value={host ?? ""} onChange={e => setHost(e.currentTarget.value || null)}>
      <option value="">{tAutomations("automations.this_host")}</option>{hosts.filter(h => !h.self).map(h => <option key={h.hostId} value={h.hostId}>{h.label ?? h.hostId} · {h.state}</option>)}
    </select></label>
    <ClientContext.Provider value={hostClient}><AutomationsHostPane key={host ?? "self"} host={host} /></ClientContext.Provider>
  </div>;
}

function AutomationsHostPane({ host }: { host: string | null }) {
  const { automations, adapters, projects, swarms, readError, error, busy, offline, at, cacheKey, perform, remove, refreshAfterSave } = useAutomationsWorkspace();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  /** Das Beispiel füllt nur das Formular; angelegt wird erst beim Speichern, und dann pausiert. */
  const [example, setExample] = useState(false);
  const [editing, setEditing] = useState<AutomationInfo | null>(null);
  const selected = automations?.find(a => a.definition.id === selectedId) ?? null;

  return <div class="swarms-pane automations-pane" data-testid="automations-pane">
    <div class="swarms-list">
      <div class="swarms-list-head"><span class="brand-cube" aria-hidden="true" /><h3>{t("common.automations")}</h3><Button variant={showNew ? "subtle" : "primary"} disabled={offline || busy} onClick={() => { setShowNew(value => !value); setExample(false); setEditing(null); }}>{showNew ? "Abbrechen" : "Neue Automation"}</Button></div>
      {at && <p>{t("app.data_from")} <time data-testid="automations-asof" dateTime={at}>{new Date(at).toLocaleString("de-DE")}</time></p>}
      {offline && <p role="status" data-testid="automations-offline">{tAutomations("automations.offline_locked")}</p>}
      {readError && <div class="files-error" role="alert">{readError}</div>}
      {error && <div class="files-error" role="alert" data-testid="automations-error">{error}</div>}
      <AutomationList automations={automations} selectedId={selectedId} busy={busy} offline={offline} readError={readError}
        onSelect={(id) => { setSelectedId(id); setShowNew(false); setEditing(null); }} onPerform={(info, action) => void perform(info, action, setSelectedId)} onEdit={(info) => { setEditing(info); setShowNew(false); }} onExample={() => { setExample(true); setShowNew(true); setEditing(null); }} />
      <details class="automation-once">
        <summary>{tAutomations("automations.start_temp_session")}</summary>
        <TempSessionCard adapters={adapters} projects={projects} disabled={offline} />
      </details>
      <ExternalJobsSection offline={offline} cacheKey={cacheKey} />
    </div>
    {(showNew || editing) && <AutomationForm key={editing?.definition.id ?? "new"} adapters={adapters.map(a => a.id)} projects={projects.map(p => p.path)} swarms={swarms} editing={editing} example={example} disabled={offline}
        onSaved={() => { setShowNew(false); setEditing(null); refreshAfterSave(); }} onCancel={() => { setShowNew(false); setEditing(null); }} />}
    {selected && !editing && !showNew && <AutomationDetail info={selected} offline={offline} cacheKey={cacheKey} host={host} busy={busy} onRepeat={() => void perform(selected, "run")} onDelete={() => void remove(selected)} />}
  </div>;
}

