import { useState } from "preact/hooks";
import { moveEntry, sameTarget, upsertEntry } from "../domain/entries.ts";
import { obsidianUri } from "../domain/obsidian.ts";
import { sharesSiteWithHub, type EmbedProblem, type EntryVerdict } from "../domain/target.ts";
import type { AppEntry, AppsDefectReason, AppsSaveFailure } from "../domain/types.ts";
import { useAppsFrame } from "../application/frame-context.ts";
import { useApps, useVaultRoots } from "../application/use-apps.ts";
import { tApps, type AppsI18nKey } from "../i18n.ts";
import { Button, Field, Modal, Select, Switch } from "../../../shared/ui/index.ts";
import { AppIcon } from "./AppIcon.tsx";
import { AppsDialogs } from "./AppsDialogs.tsx";
import { LauncherTakeover } from "./LauncherTakeover.tsx";
import { SettingsSection } from "./settings-ui.tsx";
import { OPENS_TEXT, PROBLEM_TEXT } from "./texts.ts";

/** `desktop` entsteht nur durch Übernehmen aus dem Starter (EPIC-P125), nie durch Wahl im Formular. */
type TemplateChoice = "weblink" | "excalidraw" | "obsidian" | "desktop";
/** `url` für Weblink und Einbettung; `vault` (in Obsidian) und `root` (Notizen-Ordner des Hubs, leer = keine) für Obsidian; `desktopId` für den Starter. */
type Draft = { template: TemplateChoice; name: string; icon: string; url: string; vault: string; root: string; desktopId: string };
type FormState = { draft: Draft; base: Pick<AppEntry, "id" | "visible">; changing: boolean };
type DraftProblem = "name" | "icon" | "vault" | EmbedProblem;

const DEFECT_TEXT: Record<AppsDefectReason, AppsI18nKey> = {
  id: "apps.defect_id",
  name: "apps.defect_name",
  icon: "apps.defect_icon",
  kind: "apps.defect_kind",
  field: "apps.defect_field",
  url: "apps.defect_url",
  template: "apps.defect_template",
  vault: "apps.defect_vault",
  root: "apps.defect_root",
  desktop: "apps.defect_desktop",
  duplicate: "apps.defect_duplicate",
};
const SAVE_ERROR_TEXT: Record<AppsSaveFailure, AppsI18nKey> = {
  invalid: "apps.error_incomplete",
  write: "apps.error_write",
  unsupported: "apps.error_unsupported",
  unavailable: "apps.error_unavailable",
};
const CLOSED: FormState = { changing: false, base: { id: "", visible: true }, draft: { template: "weblink", name: "", icon: "", url: "", vault: "", root: "", desktopId: "" } };
const TEMPLATE_TEXT: Record<TemplateChoice, AppsI18nKey> = { weblink: "apps.template_weblink", excalidraw: "apps.template_excalidraw", obsidian: "apps.template_obsidian", desktop: "apps.template_desktop" };

function entryOf(draft: Draft, base: Pick<AppEntry, "id" | "visible">): AppEntry {
  const common = { id: base.id, name: draft.name.trim(), icon: draft.icon, visible: base.visible };
  if (draft.template === "obsidian") {
    const vault = draft.vault.trim();
    return draft.root === "" ? { ...common, kind: "obsidian", vault } : { ...common, kind: "obsidian", vault, root: draft.root };
  }
  if (draft.template === "desktop") return { ...common, kind: "desktop", desktopId: draft.desktopId };
  return draft.template === "excalidraw"
    ? { ...common, kind: "embed", template: "excalidraw", url: draft.url }
    : { ...common, kind: "external", url: draft.url };
}

function draftOf(entry: AppEntry): Draft {
  const common = { name: entry.name, icon: entry.icon };
  const closed = { url: "", vault: "", root: "", desktopId: "" };
  if (entry.kind === "embed") return { ...common, template: "excalidraw", ...closed, url: entry.url };
  if (entry.kind === "obsidian") return { ...common, template: "obsidian", ...closed, vault: entry.vault, root: entry.root ?? "" };
  if (entry.kind === "desktop") return { ...common, template: "desktop", ...closed, desktopId: entry.desktopId };
  return { ...common, template: "weblink", ...closed, url: entry.url };
}

function draftProblem(entry: AppEntry, judge: (entry: AppEntry) => EntryVerdict, icons: readonly string[]): DraftProblem | null {
  if (entry.name.length < 1 || entry.name.length > 64) return "name";
  if (!icons.includes(entry.icon)) return "icon";
  if (entry.kind === "obsidian") return obsidianUri({ vault: entry.vault }).ok ? null : "vault";
  // EPIC-P125: Ein Starter-Eintrag trägt nur seine Kennung; die prüft schon das Lesen der Liste.
  if (entry.kind === "desktop") return null;
  return judge(entry).problem ?? null;
}

/** Einstellungen → Apps: Geräteliste pflegen — anlegen, ändern, ordnen, ausblenden, entfernen. */
export function AppsSettings() {
  const frame = useAppsFrame();
  const { state, saveError, save, reset } = useApps();
  const [form, setForm] = useState<FormState | null>(null);
  const [askRemove, setAskRemove] = useState<AppEntry | null>(null);
  const [askReplace, setAskReplace] = useState<AppEntry | null>(null);
  // Feldfehler stehen erst nach einem Speicherversuch; ein frisches Formular zeigt keine Mängel.
  const [attempted, setAttempted] = useState(false);

  const entries = state.status === "ok" ? state.entries : [];
  const iconIds = frame.icons.map((icon) => icon.id);
  const view = form ?? CLOSED;
  // Die Notizen-Ordner des Hubs liest nur das Formular für Obsidian; ein neuer Entwurf hat noch keine Zuordnung.
  const roots = useVaultRoots(view.draft.template === "obsidian");
  const entry = entryOf(view.draft, view.base);
  const verdict = frame.judge(entry);
  const problem = form ? draftProblem(entry, frame.judge, iconIds) : null;
  const nameError = attempted && problem === "name" ? tApps("apps.error_name") : undefined;
  const iconError = attempted && problem === "icon" ? tApps("apps.error_icon") : undefined;
  const vaultError = attempted && problem === "vault" ? tApps("apps.error_vault") : undefined;
  const targetError = attempted && problem !== null && problem !== "name" && problem !== "icon" && problem !== "vault" ? tApps(PROBLEM_TEXT[problem]) : undefined;
  const externalUrl = form !== null && problem === null && entry.kind === "external" && !verdict.problem ? entry.url : null;
  // T115.7: Auf gleicher Site wie der Hub teilen der eigene Tab und der Rahmen den Browserspeicher — der Hinweis sagt das, statt das Gegenteil.
  const sameSite = externalUrl !== null && sharesSiteWithHub(new URL(externalUrl), frame.hubOrigin);
  const title = view.changing ? tApps("apps.form_change") : tApps("apps.form_add");
  const set = (patch: Partial<Draft>): void => setForm((current) => (current ? { ...current, draft: { ...current.draft, ...patch } } : current));

  const openAdd = (): void => {
    setAttempted(false);
    setForm({
      changing: false,
      base: { id: crypto.randomUUID(), visible: true },
      draft: { template: "weblink", name: "", icon: iconIds[0] ?? "", url: "", vault: "", root: "", desktopId: "" },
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

      <div class="apps-actions">
        <Button variant="primary" onClick={openAdd} disabled={state.status !== "ok"}>{tApps("apps.add")}</Button>
        <LauncherTakeover entries={entries} onSave={(next) => save(next).ok} disabled={state.status !== "ok"} />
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
                  <AppIcon desktopId={candidate.kind === "desktop" ? candidate.desktopId : null} icon={candidate.icon} /> {candidate.name}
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
                <Button size="sm" onClick={() => openChange(candidate)}>{tApps("apps.change")}</Button>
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
          // Ein übernommener Eintrag bleibt beim Starter: Ein Weblink wäre ein anderer Eintrag mit eigenem Ziel.
          options={(view.draft.template === "desktop" ? (["desktop"] as const) : (["weblink", "excalidraw", "obsidian"] as const)).map((value) => ({
            value,
            label: tApps(TEMPLATE_TEXT[value]),
          }))}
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
        {view.draft.template === "obsidian" ? (
          <>
            <Field
              label={tApps("apps.vault")}
              value={view.draft.vault}
              maxLength={256}
              placeholder={tApps("apps.vault_hint")}
              onInput={(vault) => set({ vault })}
              error={vaultError}
            />
            <Select<string>
              label={tApps("apps.mapping")}
              hint={tApps("apps.mapping_hint")}
              value={view.draft.root === "" || roots.some((item) => item.root === view.draft.root) ? view.draft.root : ""}
              options={[
                { value: "", label: tApps("apps.mapping_none") },
                ...roots.map((item) => ({ value: item.root, label: tApps("apps.mapping_vault", { label: item.label }) })),
                // Eine gespeicherte Zuordnung, die der Hub nicht mehr meldet, bleibt wählbar statt still zu verschwinden.
                ...(view.draft.root !== "" && !roots.some((item) => item.root === view.draft.root)
                  ? [{ value: view.draft.root, label: tApps("apps.mapping_other", { root: view.draft.root }) }]
                  : []),
              ]}
              onChange={(root) => set({ root })}
            />
          </>
        ) : view.draft.template === "desktop" ? (
          <p class="dim">{tApps("apps.desktop_hint")}</p>
        ) : (
          <Field
            label={tApps("apps.target")}
            type="url"
            value={view.draft.url}
            placeholder={tApps("apps.target_hint")}
            hint={view.draft.template === "excalidraw" ? tApps("apps.target_hint_embed") : undefined}
            onInput={(url) => set({ url })}
            error={targetError}
          />
        )}
        <p class="dim" data-testid="apps-opens-as">
          {tApps("apps.opens_as")}: {tApps(OPENS_TEXT[verdict.kind])}
          {form && problem !== null && problem !== "name" && problem !== "icon" ? ` · ${problem === "vault" ? tApps("apps.error_vault") : tApps(PROBLEM_TEXT[problem])}` : ""}
        </p>
        {externalUrl !== null && <p class="dim">{tApps(sameSite ? "apps.opens_same_site_hint" : "apps.opens_external_hint")}</p>}
        <div>
          <Button onClick={() => setForm(null)}>{tApps("apps.cancel")}</Button>
          {externalUrl !== null && <Button onClick={() => frame.openExternal(externalUrl)}>{tApps("apps.try")}</Button>}
          <Button variant="primary" onClick={submit}>{tApps("apps.save")}</Button>
        </div>
      </Modal>

      <AppsDialogs
        askRemove={askRemove}
        askReplace={askReplace}
        onCloseRemove={() => setAskRemove(null)}
        onCloseReplace={() => setAskReplace(null)}
        onConfirmRemove={() => { const target = askRemove; setAskRemove(null); if (target) removeNow(target); }}
        onConfirmReplace={() => {
          const next = askReplace;
          setAskReplace(null);
          if (next && save(upsertEntry(entries, next)).ok) setForm(null);
        }}
      />
    </SettingsSection>
  );
}
