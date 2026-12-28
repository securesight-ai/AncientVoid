import { Sheet, Button } from "../shared/ui/index.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  activeShortcutIds,
  CATALOG,
  registerShortcut,
  shortcut,
  type ShortcutInfo,
} from "./shortcut-registry.ts";
import {
  KEY_ACTIONS,
  keyAction,
  keyLabel,
  type KeyAction,
} from "./key-actions.ts";
import {
  readLearned,
  standOf,
  suggestions,
  type LearnedStore,
  type Stand,
} from "./key-learning.ts";
import { keysUsable } from "./shortcut-hint.ts";
import { tApp, type AppI18nKey } from "./i18n.ts";

/**
 * EPIC-P51 T51.7, seit EPIC-P128 T128.13 Übungsblatt: `?` zeigt drei Vorschläge, die gelehrten Aktionen mit Lernstand
 * und Sprachbeispiel und darunter alle übrigen Kürzel aus der Registry (keine zweite Liste).
 */
const STAND_KEY: Record<Stand, AppI18nKey> = { neu: "app.key_stand_neu", übt: "app.key_stand_uebt", sitzt: "app.key_stand_sitzt" };

function Row({ info }: { info: ShortcutInfo }) {
  return (
    <div class="cheatsheet-row">
      <span class="cheatsheet-key">{info.label}</span>
      <span class="cheatsheet-desc">
        {info.description}
        {info.where ? <span class="dim"> — {info.where}</span> : null}
      </span>
    </div>
  );
}

function ActionRow({ action, learned }: { action: KeyAction; learned: LearnedStore }) {
  const stand = standOf(learned.actions[action.id]);
  return (
    <div class="cheatsheet-row" data-action={action.id}>
      <span class="cheatsheet-key">{keyLabel(action)}</span>
      <span class="cheatsheet-desc">
        {tApp(action.name)}
        {action.say && <span class="dim"> „{tApp(action.say)}“</span>}
      </span>
      <span class={`cheatsheet-stand${stand === "sitzt" ? " done" : ""}`}>{tApp(STAND_KEY[stand])}</span>
    </div>
  );
}

export function CheatSheet() {
  const [open, setOpen] = useState(false);
  const [live, setLive] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const offToggle = registerShortcut("cheatsheet.toggle", (e) => {
      e.preventDefault();
      setQuery("");
      setOpen((o) => {
        if (!o) setLive(activeShortcutIds());
        return !o;
      });
    });
    return offToggle;
  }, []);
  useEffect(() => {
    if (!open) return;
    return registerShortcut("cheatsheet.close", (e) => {
      e.preventDefault();
      setOpen(false);
    });
  }, [open]);

  if (!open) return null;
  const q = query.trim().toLocaleLowerCase();
  const hit = (...texts: (string | undefined)[]) => !q || texts.some((x) => x?.toLocaleLowerCase().includes(q));
  const hitInfo = (s: ShortcutInfo) => hit(s.label, s.description, s.where);
  const learned = readLearned();
  const actions = KEY_ACTIONS.filter((a) => hit(keyLabel(a), tApp(a.name), a.say && tApp(a.say)));
  const next = q ? [] : suggestions(learned).map((id) => keyAction(id)!);
  const globalKm = CATALOG.filter((s) => s.scope === "global" && !s.hidden && !s.localOnly && !keyAction(s.id) && hitInfo(s));
  const local = CATALOG.filter((s) => s.localOnly === true && hitInfo(s));
  // Kontext: Overlay-Esc-Kürzel, deren Panel gerade offen ist (Registry-live).
  const openOverlays = live
    .map((id) => shortcut(id))
    .filter((s): s is ShortcutInfo => s?.scope === "overlay" && s.id !== "cheatsheet.close" && hitInfo(s));
  const group = (title: string, rows: ShortcutInfo[]) => rows.length > 0 && (
    <>
      <div class="cheatsheet-head dim">{title}</div>
      {rows.map((s) => <Row key={s.id} info={s} />)}
    </>
  );

  return (
    <Sheet open onClose={() => setOpen(false)} preferred={() => (keysUsable() ? search.current : null)} label={tApp("app.shortcut_overview")} class="cheatsheet">
      <div class="cheatsheet-title">
        <span class="brand-cube" aria-hidden="true" />
        <strong>{tApp("app.keyboard_shortcuts")}</strong>
        <Button aria-label={tApp("app.close_overview")} onClick={() => setOpen(false)}>
          ✕
        </Button>
      </div>
      <input ref={search} type="search" class="cheatsheet-search" value={query} placeholder={tApp("app.key_filter")} aria-label={tApp("app.key_filter")}
        onInput={(e) => setQuery(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (query ? e.key !== "Escape" : e.key !== "?") return;
          e.preventDefault();
          if (query) setQuery("");
          else setOpen(false);
        }} />
      {next.length > 0 && (
        <section class="cheatsheet-next" data-testid="cheatsheet-next" aria-label={tApp("app.key_suggest")}>
          <div class="cheatsheet-head dim">{tApp("app.key_suggest")}</div>
          <ul>
            {next.map((a) => <li key={a.id}><kbd>{keyLabel(a)}</kbd><span>{tApp(a.name)}</span></li>)}
          </ul>
        </section>
      )}
      {group(tApp("app.just_open"), openOverlays)}
      {(actions.length > 0 || globalKm.length > 0) && <div class="cheatsheet-head dim">{tApp("app.everywhere")}</div>}
      {actions.map((a) => <ActionRow key={a.id} action={a} learned={learned} />)}
      {globalKm.map((s) => <Row key={s.id} info={s} />)}
      {group(tApp("app.input_interaction"), local)}
      {actions.length + globalKm.length + local.length + openOverlays.length === 0 && <p role="status">{tApp("app.key_none_found")}</p>}
      <div class="dim cheatsheet-note">
        {tApp("app.assignments_in")} <code>{tApp("app.tastatur_docs")}</code> {tApp("app.firefox_note")}
      </div>
    </Sheet>
  );
}
