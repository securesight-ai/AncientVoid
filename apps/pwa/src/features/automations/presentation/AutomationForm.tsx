import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import type { AutomationInfo, Swarm } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { scheduleOf, useAutomationSave, useProjectActions, useSchedulePreview } from "../application/use-automation-form.ts";
import { occurrenceText } from "../application/schedule-text.ts";
import { tAutomations } from "../i18n.ts";

const TZ_SUGGESTIONS = ["Europe/Berlin", "Europe/London", "UTC", "America/New_York"];

export function AutomationForm({ adapters, projects, swarms, editing, example = false, disabled, onSaved, onCancel }: {
  adapters: string[];
  projects: string[];
  swarms: Swarm[];
  editing: AutomationInfo | null;
  /** Mit dem Beispiel aus dem Leerzustand vorbelegen. */
  example?: boolean;
  disabled: boolean;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [step, setStep] = useState(0);
  const existing = editing?.definition ?? null;
  const target = existing?.target;
  const [targetKind, setTargetKind] = useState<"session" | "swarm" | "script">(target && target.kind !== "loop" ? target.kind : "session");
  const [templateId, setTemplateId] = useState(target?.kind === "swarm" ? target.templateId : "");
  const [actionId, setActionId] = useState(target?.kind === "script" ? target.actionId : "");
  const [label, setLabel] = useState(existing?.label ?? (example ? tAutomations("automations.example_label") : ""));
  const [weekdays, setWeekdays] = useState<number[]>(existing?.schedule.kind === "preset" ? existing.schedule.weekdays ?? [1] : [1]);
  const [harness, setHarness] = useState(target?.kind === "session" ? target.harness : "");
  const [model, setModel] = useState(target?.kind === "session" && target.model ? target.model : "");
  const [project, setProject] = useState(target?.kind === "session" || target?.kind === "script" ? target.project : "");
  const [workdir, setWorkdir] = useState<"worktree" | "direct">(target?.kind === "session" ? target.workdir : "worktree");
  const [scheduleKind, setScheduleKind] = useState<"preset" | "cron">(existing?.schedule.kind === "cron" ? "cron" : "preset");
  const [preset, setPreset] = useState<"hourly" | "daily" | "weekly" | "weekday">(existing?.schedule.kind === "preset" ? existing.schedule.preset : example ? "weekday" : "daily");
  const [localTime, setLocalTime] = useState(existing?.schedule.kind === "preset" && existing.schedule.localTime ? existing.schedule.localTime : example ? "08:00" : "09:00");
  const [cron, setCron] = useState(existing?.schedule.kind === "cron" ? existing.schedule.cron : "* * * * *");
  const [timezone, setTimezone] = useState(existing?.schedule.timezone ?? "Europe/Berlin");
  const [precheckActionId, setPrecheckActionId] = useState(existing?.precheckActionId ?? "");
  const [maxParallel, setMaxParallel] = useState(existing?.grant.maxParallel ?? 1);
  const [missedGraceMinutes, setMissedGraceMinutes] = useState(Math.round((existing?.grant.missedGraceMs ?? 0) / 60_000));
  const [promptText, setPromptText] = useState(example ? tAutomations("automations.example_prompt") : "");

  const preview = useSchedulePreview(scheduleOf({ scheduleKind, preset, localTime, weekdays, cron, timezone }), disabled);
  const { actions, loading: actionsLoading, error: actionsError } = useProjectActions(targetKind === "script", project);
  const { error, busy, save } = useAutomationSave(editing, disabled, onSaved);
  const submit = () => save({ label, targetKind, templateId, actionId, harness, model, project, workdir, scheduleKind, preset, localTime, weekdays, cron, timezone, precheckActionId, maxParallel, missedGraceMinutes, promptText });

  return (
    <form key={existing?.id ?? "new"} class="automation-form" data-testid="automation-form" onSubmit={(e) => { e.preventDefault(); if (!existing && step < 2) setStep(step + 1); else void submit(); }}>
      <h4>{existing ? `„${existing.label}" bearbeiten` : "Neue Automation"}</h4>
      {error && <div class="files-error" role="alert">{error}</div>}
      {!existing && <div class="sw-rail">{[tAutomations("automations.what"), tAutomations("automations.when"), tAutomations("automations.save_step")].map((name, i) =>
        <span key={name} aria-current={step === i ? "step" : undefined}>{name}</span>)}</div>}
      {(existing || step === 0) && <fieldset>
        <legend>{tAutomations("automations.task")}</legend>
        <label>{tAutomations("automations.label")}
          <input value={label} onInput={(e) => setLabel(e.currentTarget.value)} maxlength={80} placeholder={tAutomations("automations.morning_briefing")} required />
        </label>
        <label>{tAutomations("automations.automation_type")}<select value={targetKind} onChange={e => setTargetKind(e.currentTarget.value as "session" | "swarm" | "script")}><option value="session">{tAutomations("automations.cron_session_trigger")}</option><option value="swarm">{tAutomations("automations.service_agent_swarm")}</option><option value="script">{tAutomations("automations.script_start")}</option></select></label>
        {targetKind === "swarm" ? <label>{tAutomations("automations.swarm_template")}<select value={templateId} onChange={e => setTemplateId(e.currentTarget.value)} required><option value="">{tAutomations("automations.choose_existing_swarm")}</option>{swarms.filter(swarm => swarm.tasks.length > 0).map(swarm => <option key={swarm.id} value={swarm.id}>{swarm.title}</option>)}</select></label> : targetKind === "script" ? <>
        <label>{t("newsession.project")}
          <input list="automation-projects" value={project} onInput={(e) => setProject(e.currentTarget.value)} placeholder={tAutomations("automations.path_to_repo")} required />
        </label>
        <label>{tAutomations("automations.action")}
          <select value={actionId} onChange={e => setActionId(e.currentTarget.value)} required disabled={!project.trim() || actionsLoading}>
            <option value="">{actionsLoading ? "lade Aktionen…" : project.trim() ? "Registrierte Aktion wählen" : "zuerst Projekt angeben"}</option>
            {(actions ?? []).map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </label>
        {actionsError && <div class="files-error" role="alert">{actionsError}</div>}
        {!actionsError && !actionsLoading && actions?.length === 0 && project.trim() && <p class="swarm-meta">{tAutomations("automations.no_registered_actions")}</p>}
        <p class="swarm-meta">{tAutomations("automations.script_start_desc")}</p>
        </> : <>
        <div class="form-grid">
          <label>{t("status.harness")}
            <input list="automation-adapters" value={harness} onInput={(e) => setHarness(e.currentTarget.value)} placeholder={tAutomations("automations.dummy")} required />
          </label>
          <datalist id="automation-adapters">{adapters.map((a) => <option key={a} value={a} />)}</datalist>
          <label>{tAutomations("automations.model_optional")}
            <input value={model} onInput={(e) => setModel(e.currentTarget.value)} />
          </label>
        </div>
        <label>{t("newsession.project")}
          <input list="automation-projects" value={project} onInput={(e) => setProject(e.currentTarget.value)} placeholder={tAutomations("automations.path_to_repo")} required />
        </label>
        <div class="form-grid">
          <label>{t("newsession.workplace")}
            <select value={workdir} onChange={(e) => setWorkdir(e.currentTarget.value as "worktree" | "direct")}>
              <option value="worktree">{tAutomations("automations.worktree_default")}</option>
              <option value="direct">{tAutomations("automations.direct_checkout")}</option>
            </select>
          </label>

        </div>
        </>}
        <datalist id="automation-projects">{projects.map((p) => <option key={p} value={p} />)}</datalist>
        {targetKind === "session" && <label>{tAutomations(existing ? "automations.prompt_keep" : "automations.prompt")}
          <textarea rows={4} value={promptText} onInput={(e) => setPromptText(e.currentTarget.value)} placeholder={tAutomations("automations.what_run_should")} required={!existing} />
        </label>}
      </fieldset>}
      {(existing || step === 1) && <>
      <fieldset>
        <legend>{tAutomations("automations.schedule")}</legend>
        <label>{tAutomations("automations.time_zone")}
          <input list="automation-timezones" value={timezone} onInput={(e) => setTimezone(e.currentTarget.value)} />
        </label>
        <datalist id="automation-timezones">{TZ_SUGGESTIONS.map((tz) => <option key={tz} value={tz} />)}</datalist>
        <div class="form-grid">
          <label>{tAutomations("automations.type")}
            <select value={scheduleKind} onChange={(e) => setScheduleKind(e.currentTarget.value as "preset" | "cron")}>
              <option value="preset">{tAutomations("automations.preset")}</option>
              <option value="cron">{tAutomations("automations.cron_5_fields")}</option>
            </select>
          </label>
          {scheduleKind === "preset" ? (
            <>
              <label>{tAutomations("automations.preset")}
                <select value={preset} onChange={(e) => setPreset(e.currentTarget.value as "hourly" | "daily" | "weekly" | "weekday")}>
                  <option value="hourly">{tAutomations("automations.hourly")}</option>
                  <option value="daily">{tAutomations("automations.daily")}</option>
                  <option value="weekly">{tAutomations("automations.weekly")}</option>
                  <option value="weekday">{tAutomations("automations.weekdays_short")}</option>
                </select>
              </label>
              {preset !== "hourly" && (
                <label>{tAutomations("automations.time_local")}
                  <input type="time" value={localTime} onInput={(e) => setLocalTime(e.currentTarget.value)} />
                </label>
              )}
            </>
          ) : (
            <label>{tAutomations("automations.cron_fields")}
              <input value={cron} onInput={(e) => setCron(e.currentTarget.value)} placeholder="*/15 9-17 * * 1-5" />
            </label>
          )}
        </div>
      </fieldset>
      {scheduleKind === "preset" && preset === "weekly" && <fieldset><legend>{tAutomations("automations.weekdays")}</legend>{["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"].map((day, index) => <label key={day}><input type="checkbox" checked={weekdays.includes(index)} onChange={() => setWeekdays(days => days.includes(index) ? days.filter(d => d !== index) : [...days, index].sort())} />{day}</label>)}</fieldset>}
      </>}
      {step === 2 && <strong>{label} · {targetKind} · {timezone}</strong>}
      {(existing || step > 0) && <div class="automation-preview" data-testid="automation-form-preview" aria-live="polite">
        <strong>{tAutomations("automations.preview_title")}</strong>
        {preview.error
          ? <p role="alert">{preview.error}</p>
          : preview.occurrences === null
            ? <p>{disabled ? tAutomations("automations.preview_offline") : tAutomations("automations.preview_loading")}</p>
            : preview.occurrences.length === 0
              ? <p>{tAutomations("automations.no_occurrence")}</p>
              : <ul class="automation-occurrences">{preview.occurrences.map(o => <li key={o.utc}><time dateTime={o.utc}>{occurrenceText(o.utc, timezone.trim())}</time></li>)}</ul>}
      </div>}
      {(existing || step === 2) && <>
      <details>
        <summary>{tAutomations("automations.advanced")}</summary>
        <div class="form-grid">
          <label>{tAutomations("automations.precheck_action")}
            <input value={precheckActionId} onInput={(e) => setPrecheckActionId(e.currentTarget.value)} placeholder={tAutomations("automations.git_status")} />
          </label>
          <label>{tAutomations("automations.max_parallel")}
            <input type="number" min={1} max={4} value={maxParallel} onInput={(e) => setMaxParallel(Number(e.currentTarget.value) || 1)} />
          </label>
          <label>{tAutomations("automations.catchup_window")}
            <input type="number" min={0} max={1440} value={missedGraceMinutes} onInput={(e) => setMissedGraceMinutes(Number(e.currentTarget.value) || 0)} />
          </label>
        </div>
      </details>
      <p class="swarm-meta">{tAutomations("automations.new_disabled")}</p>
      </>}
      <div class="automation-form-actions">
        {step > 0 && <Button type="button" disabled={busy} onClick={() => setStep(step - 1)}>{tAutomations("automations.back")}</Button>}
        <Button variant="primary" type="submit" disabled={busy || disabled || (step > 0 && (!preview.occurrences || !!preview.error))}>{existing ? "Speichern" : step < 2 ? tAutomations("automations.next") : "Anlegen"}</Button>
        <Button onClick={onCancel}>{t("common.cancel")}</Button>
      </div>
    </form>
  );
}
