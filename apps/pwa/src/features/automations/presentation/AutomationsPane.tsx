import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useMemo, useState } from "preact/hooks";
import type { AutomationInfo, Swarm } from "@ancientvoid/contracts";
import { AutomationForm } from "./AutomationForm.tsx";
import { AutomationDetail } from "./AutomationDetail.tsx";
import { ExternalJobsSection } from "./ExternalJobsSection.tsx";
import { AutomationList } from "./AutomationList.tsx";
import { TempSessionCard } from "./TempSessionCard.tsx";
import { useAutomationsActions, useHostClient } from "../application/use-automations-actions.ts";
import { ClientContext, useAutomationsFrame, useHubStatus } from "../application/frame-context.ts";
import { REASON_LABEL, STATE_LABEL } from "../domain/labels.ts";
import { Button } from "../../../shared/ui/index.ts";
import { tAutomations } from "../i18n.ts";

export function AutomationsPane() {
  const [host, setHost] = useState<string | null>(null);
  const automationsFrame = useAutomationsFrame();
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
  const automationsFrame = useAutomationsFrame();
  const hub = useAutomationsActions();
  const [automations, setAutomations] = useState<AutomationInfo[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adapters, setAdapters] = useState<{ id: string }[]>([]);
  const [projects, setProjects] = useState<{ path: string }[]>([]);
  const [swarms, setSwarms] = useState<Swarm[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [editing, setEditing] = useState<AutomationInfo | null>(null);
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(false);
  const [at, setAt] = useState("");
  const [cacheKey, setCacheKey] = useState("");
  const [networkAvailable, setNetworkAvailable] = useState(navigator.onLine);

  useEffect(() => {
    const update = () => setNetworkAvailable(navigator.onLine);
    window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    void automationsFrame.cache.key(hub.automationsScope).then(key => {
      if (!alive) return;
      setCacheKey(key);
      const cached = automationsFrame.cache.read(key);
      if (cached) { setAutomations(cached.list); setAt(cached.at); }
      let pending = false;
      const tick = async () => {
        if (pending || !alive) return;
        pending = true;
        try {
          const list = await hub.automations();
          if (!alive) return;
          const fetchedAt = new Date().toISOString();
          setAutomations(list); setAt(fetchedAt); setOnline(true); setReadError("");
          automationsFrame.cache.write(key, { at: fetchedAt, list, histories: automationsFrame.cache.read(key)?.histories ?? [] });
        } catch (err) {
          if (alive) { setOnline(false); setReadError(err instanceof Error ? err.message : "Abruf fehlgeschlagen"); }
        } finally { pending = false; }
      };
      void tick(); timer = setInterval(tick, 3000);
    }).catch(err => { if (alive) setReadError(String(err)); });
    return () => { alive = false; if (timer) clearInterval(timer); };
  }, [hub]);

  useEffect(() => {
    let alive = true;
    void Promise.all([hub.adapters(), hub.projects(), hub.swarmList()]).then(([a, p, r]) => {
      if (alive) { setAdapters(a); setProjects(p.projects); setSwarms(r); }
    }).catch(err => { if (alive) setError(err instanceof Error ? err.message : "Ziele nicht lesbar"); });
    return () => { alive = false; };
  }, [hub]);

  const offline = !online || !networkAvailable;
  const refresh = async () => { const list = await hub.automations(); setAutomations(list); };
  const selected = automations?.find(a => a.definition.id === selectedId) ?? null;
  const perform = async (info: AutomationInfo, action: "run" | "enable") => {
    if (offline || !navigator.onLine) return;
    setBusy(true); setError("");
    try {
      if (action === "enable") await hub.automationSetEnabled(info.definition.id, !info.definition.enabled, info.definition.generation);
      else {
        const claim = await hub.automationRunNow(info.definition.id, info.definition.generation);
        setSelectedId(info.definition.id);
        if (claim.state === "skipped" || claim.state === "unknown") setError(`${STATE_LABEL[claim.state]}: ${claim.reason ? REASON_LABEL[claim.reason] : claim.detail ?? "Start unklar"}`);
      }
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Operation fehlgeschlagen"); }
    finally { setBusy(false); }
  };

  return <div class="swarms-pane automations-pane" data-testid="automations-pane">
    <div class="swarms-list">
      <div class="swarms-list-head"><h3>{t("common.automations")}</h3><Button variant={showNew ? "subtle" : "primary"} disabled={offline || busy} onClick={() => { setShowNew(value => !value); setEditing(null); }}>{showNew ? "Abbrechen" : "Neue Automation"}</Button></div>
      {at && <p>{t("app.data_from")} <time data-testid="automations-asof" dateTime={at}>{new Date(at).toLocaleString("de-DE")}</time></p>}
      {offline && <p role="status" data-testid="automations-offline">{tAutomations("automations.offline_locked")}</p>}
      {readError && <div class="files-error" role="alert">{readError}</div>}
      {error && <div class="files-error" role="alert" data-testid="automations-error">{error}</div>}
      {(showNew || editing) && <AutomationForm key={editing?.definition.id ?? "new"} adapters={adapters.map(a => a.id)} projects={projects.map(p => p.path)} swarms={swarms} editing={editing} disabled={offline}
        onSaved={() => { setShowNew(false); setEditing(null); void refresh().catch(err => setError(String(err))); }} onCancel={() => { setShowNew(false); setEditing(null); }} />}
      <details class="automation-once">
        <summary>{tAutomations("automations.start_temp_session")}</summary>
        <TempSessionCard adapters={adapters} projects={projects} disabled={offline} />
      </details>
      <AutomationList automations={automations} selectedId={selectedId} busy={busy} offline={offline} readError={readError}
        onSelect={setSelectedId} onPerform={(info, action) => void perform(info, action)} onEdit={(info) => { setEditing(info); setShowNew(false); }} />
      <ExternalJobsSection offline={offline} cacheKey={cacheKey} />
    </div>
    {selected && <AutomationDetail info={selected} offline={offline} cacheKey={cacheKey} host={host} />}
  </div>;
}

