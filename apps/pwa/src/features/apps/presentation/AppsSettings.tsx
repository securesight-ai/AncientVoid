import { useState } from "preact/hooks";
import { moveEntry, sameTarget, upsertEntry } from "../domain/entries.ts";
import type { EmbedProblem, EntryVerdict } from "../domain/target.ts";
import type { AppEntry, AppsDefectReason, AppsSaveFailure } from "../domain/types.ts";
import { useAppsFrame } from "../application/frame-context.ts";
import { useApps } from "../application/use-apps.ts";
import { tApps, type AppsI18nKey } from "../i18n.ts";
import { Button, ConfirmDialog, Field, Modal, Select, Switch } from "../../../shared/ui/index.ts";
import { SettingsSection } from "./settings-ui.tsx";

type TemplateChoice = "weblink" | "excalidraw";
type Draft = { template: TemplateChoice; name: string; icon: string; url: string };
type FormState = { draft: Draft; base: Pick<AppEntry, "id" | "visible">; changing: boolean };
type DraftProblem = "name" | "icon" | EmbedProblem;

const OPENS_TEXT: Record<EntryVerdict["kind"], AppsI18nKey> = {
  embed: "apps.opens_embed",
  external: "apps.opens_external",
  device: "apps.opens_device",
};
const PROBLEM_TEXT: Record<EmbedProblem, AppsI18nKey> = {
  scheme: "apps.problem_scheme",
  userinfo: "apps.problem_userinfo",
  control: "apps.problem_control",
  host: "apps.problem_host",
  query: "apps.problem_query",
  fragment: "apps.problem_fragment",
  path: "apps.problem_path",
  "not-allowed": "apps.problem_not_allowed",
  hub: "apps.problem_hub",
};
const DEFECT_TEXT: Record<AppsDefectReason, AppsI18nKey> = {
  id: "apps.defect_id",
  name: "apps.defect_name",
  icon: "apps.defect_icon",
  kind: "apps.defect_kind",
  field: "apps.defect_field",
  url: "apps.defect_url",
  template: "apps.defect_template",
  vault: "apps.defect_vault",
  duplicate: "apps.defect_duplicate",
};
const SAVE_ERROR_TEXT: Record<AppsSaveFailure, AppsI18nKey> = {
  invalid: "apps.error_incomplete",
  write: "apps.error_write",
  unsupported: "apps.error_unsupported",
  unavailable: "apps.error_unavailable",
};
const CLOSED: FormState = { changing: false, base: { id: "", visible: true }, draft: { template: "weblink", name: "", icon: "", url: "" } };

function entryOf(draft: Draft, base: Pick<AppEntry, "id" | "visible">): AppEntry {
  const common = { id: base.id, name: draft.name.trim(), icon: draft.icon, visible: base.visible };
  return draft.template === "excalidraw"
    ? { ...common, kind: "embed", template: "excalidraw", url: draft.url }
    : { ...common, kind: "external", url: draft.url };
}

function draftOf(entry: AppEntry): Draft {
  return { template: entry.kind === "embed" ? "excalidraw" : "weblink", name: entry.name, icon: entry.icon, url: entry.kind === "obsidian" ? "" : entry.url };
}

function draftProblem(entry: AppEntry, judge: (entry: AppEntry) => EntryVerdict, icons: readonly string[]): DraftProblem | null {
  if (entry.name.length < 1 || entry.name.length > 64) return "name";
  if (!icons.includes(entry.icon)) return "icon";
  return judge(entry).problem ?? null;
}

/** Einstellungen → Apps: Geräteliste pflegen. Ziele lädt erst T115.3; hier wird nur geprüft und gespeichert. */
export function AppsSettings() {
  const frame = useAppsFrame();
  const { state, saveError, save, reset } = useApps();
  const [form, setForm] = useState<FormState | null>(null);
  const [askRemove, setAskRemove] = useState<AppEntry | null>(null);
  const [askReplace, setAskReplace] = useState<AppEntry | null>(null);
  // Feldfehler stehen erst nach einem Speicherversuch; ein frisches Formular zeigt keine Mängel.
  const [attempted, setAttempted] = useState(false);

  const entries = state.status === "ok" ? state.entries : [];
  const { RenderIcon } = frame;
  const iconIds = frame.icons.map((icon) => icon.id);
  const view = form ?? CLOSED;
  const entry = entryOf(view.draft, view.base);
  const verdict = frame.judge(entry);
  const problem = form ? draftProblem(entry, frame.judge, iconIds) : null;
  const nameError = attempted && problem === "name" ? tApps("apps.error_name") : undefined;
  const iconError = attempted && problem === "icon" ? tApps("apps.error_icon") : undefined;
  const targetError = attempted && problem !== null && problem !== "name" && problem !== "icon" ? tApps(PROBLEM_TEXT[problem]) : undefined;
  const externalUrl = form !== null && problem === null && entry.kind === "external" && !verdict.problem ? entry.url : null;
  const title = view.changing ? tApps("apps.form_change") : tApps("apps.form_add");
  const set = (patch: Partial<Draft>): void => setForm((current) => (current ? { ...current, draft: { ...current.draft, ...patch } } : current));

  const openAdd = (): void => {
    setAttempted(false);
    setForm({
      changing: false,
      base: { id: crypto.randomUUID(), visible: true },
      draft: { template: "weblink", name: "", icon: iconIds[0] ?? "", url: "" },
    });
  };
  const openChange = (target: AppEntry): void => {
    setAttempted(false);
    setForm({ changing: true, base: { id: target.id, visible: target.visible }, draft: draftOf(target) });
  };
  const submit = (): void => {
    if (!form) return;
    if (problem !== null) {
      setAttempted(true);
      return;
    }
    const before = entries.find((candidate) => candidate.id === entry.id);
    // Zielwechsel bei offenem Editor erst nach ausdrücklicher Bestätigung (Regel des Epics).
    if (before && frame.isRunning(entry.id) && !sameTarget(before, entry)) {
      setAskReplace(entry);
      return;
    }
    if (save(upsertEntry(entries, entry)).ok) setForm(null);
  };
  const removeNow = (target: AppEntry): void => {
    save(entries.filter((candidate) => candidate.id !== target.id));
  };
  const remove = (target: AppEntry): void => {
    if (frame.isRunning(target.id)) setAskRemove(target);
    else removeNow(target);
  };

  return (
    <SettingsSection title={tApps("apps.title")} testid="apps-settings">
      <p class="settings-intro dim">{tApps("apps.intro")}</p>
      {state.status === "unsupported" && <p class="push-status warn" role="alert">{tApps("apps.error_unsupported")}</p>}
      {state.status === "invalid" && (
        <p class="push-status warn" role="alert">
          {tApps("apps.error_invalid_list")}{" "}
          <Button size="sm" onClick={() => reset()}>{tApps("apps.reset")}</Button>
        </p>
      )}
      {state.status === "unavailable" && <p class="push-status warn" role="alert">{tApps("apps.error_unavailable")}</p>}
      {saveError && <p class="push-status warn" role="alert">{tApps(SAVE_ERROR_TEXT[saveError])}</p>}
      {frame.embedOrigins.length === 0 && <p class="dim">{tApps("apps.embed_not_granted")}</p>}
      {frame.embedOriginProblems.length > 0 && (
        <p class="push-status warn" role="alert">{tApps("apps.embed_grant_invalid", { entries: frame.embedOriginProblems.join(", ") })}</p>
      )}
      {state.status === "ok" && state.defects.length > 0 && (
        <div data-testid="apps-defects">
          {state.defects.map((defect) => (
            <p key={defect.index} class="push-status warn" role="alert">
              {tApps("apps.defect", { index: defect.index + 1, reason: tApps(DEFECT_TEXT[defect.reason]) })}
            </p>
          ))}
          <Button size="sm" onClick={() => save(entries)}>{tApps("apps.defects_remove")}</Button>
        </div>
      )}
      {state.status === "ok" && state.notices.map((notice) => (
        <p key={notice.index} class="dim">{tApps("apps.notice_icon", { index: notice.index + 1 })}</p>
      ))}

      <div>
        <Button variant="primary" onClick={openAdd} disabled={state.status !== "ok"}>{tApps("apps.add")}</Button>
      </div>
      {state.status === "ok" && entries.length === 0 && <p class="dim">{tApps("apps.empty")}</p>}
      <div data-testid="apps-list">
        {entries.map((candidate, index) => {
          const judged = frame.judge(candidate);
          const hint = [
            tApps(OPENS_TEXT[judged.kind]),
            judged.problem ? tApps(PROBLEM_TEXT[judged.problem]) : null,
            candidate.visible ? null : tApps("apps.hidden"),
          ].filter(Boolean).join(" · ");
          return (
            <div key={candidate.id} class="setting-row apps-row" data-app-id={candidate.id}>
              <div class="setting-label">
                <span class="setting-title">
                  <RenderIcon id={candidate.icon} /> {candidate.name}
                </span>
                <span class="dim setting-hint">{hint}</span>
              </div>
              <div class="setting-control">
                <Switch
                  label={tApps("apps.show", { name: candidate.name })}
                  checked={candidate.visible}
                  onChange={(visible) => save(upsertEntry(entries, { ...candidate, visible }))}
                />
              </div>
              <div class="apps-actions">
                <Button size="sm" icon aria-label={tApps("apps.move_up", { name: candidate.name })} title={tApps("apps.move_up", { name: candidate.name })} disabled={index === 0} onClick={() => save(moveEntry(entries, index, -1))}>
                  ↑
                </Button>
                <Button size="sm" icon aria-label={tApps("apps.move_down", { name: candidate.name })} title={tApps("apps.move_down", { name: candidate.name })} disabled={index === entries.length - 1} onClick={() => save(moveEntry(entries, index, 1))}>
                  ↓
                </Button>
                {candidate.kind !== "obsidian" && <Button size="sm" onClick={() => openChange(candidate)}>{tApps("apps.change")}</Button>}
                <Button size="sm" variant="danger" onClick={() => remove(candidate)}>{tApps("apps.remove")}</Button>
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={form !== null} onClose={() => setForm(null)} label={title} title={title} testid="apps-form">
        <Select<TemplateChoice>
          label={tApps("apps.template")}
          value={view.draft.template}
          options={[
            { value: "weblink", label: tApps("apps.template_weblink") },
            { value: "excalidraw", label: tApps("apps.template_excalidraw") },
          ]}
          onChange={(template) => set({ template })}
        />
        <Field
          label={tApps("apps.name")}
          value={view.draft.name}
          maxLength={64}
          onInput={(name) => set({ name })}
          error={nameError}
        />
        <Select<string>
          label={tApps("apps.icon")}
          value={iconIds.includes(view.draft.icon) ? view.draft.icon : (iconIds[0] ?? "")}
          options={frame.icons.map((icon) => ({ value: icon.id, label: icon.label }))}
          onChange={(icon) => set({ icon })}
          error={iconError}
        />
        <Field
          label={tApps("apps.target")}
          type="url"
          value={view.draft.url}
          placeholder={tApps("apps.target_hint")}
          hint={view.draft.template === "excalidraw" ? tApps("apps.target_hint_embed") : undefined}
          onInput={(url) => set({ url })}
          error={targetError}
        />
        <p class="dim" data-testid="apps-opens-as">
          {tApps("apps.opens_as")}: {tApps(OPENS_TEXT[verdict.kind])}
          {form && problem !== null && problem !== "name" && problem !== "icon" ? ` · ${tApps(PROBLEM_TEXT[problem])}` : ""}
        </p>
        {externalUrl !== null && <p class="dim">{tApps("apps.opens_external_hint")}</p>}
        <div>
          <Button onClick={() => setForm(null)}>{tApps("apps.cancel")}</Button>
          {externalUrl !== null && <Button onClick={() => frame.openExternal(externalUrl)}>{tApps("apps.try")}</Button>}
          <Button variant="primary" onClick={submit}>{tApps("apps.save")}</Button>
        </div>
      </Modal>

      <ConfirmDialog
        open={askRemove !== null}
        onClose={() => setAskRemove(null)}
        onConfirm={() => { const target = askRemove; setAskRemove(null); if (target) removeNow(target); }}
        title={tApps("apps.remove_running_title")}
        body={askRemove ? tApps("apps.remove_running_body", { name: askRemove.name }) : ""}
        danger
        confirmLabel={tApps("apps.remove")}
        testid="apps-remove-running"
      />
      <ConfirmDialog
        open={askReplace !== null}
        onClose={() => setAskReplace(null)}
        onConfirm={() => {
          const next = askReplace;
          setAskReplace(null);
          if (next && save(upsertEntry(entries, next)).ok) setForm(null);
        }}
        title={tApps("apps.replace_running_title")}
        body={askReplace ? tApps("apps.replace_running_body", { name: askReplace.name }) : ""}
        confirmLabel={tApps("apps.save")}
        testid="apps-replace-running"
      />
    </SettingsSection>
  );
}
