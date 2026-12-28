import { shortcut } from "./shortcut-registry.ts";
import type { AppI18nKey } from "./i18n.ts";

/**
 * EPIC-P128 T128.10: die Aktionen, die Hinweis, Übungsblatt und Befehlsleiste lehren. Das Kürzel gehört
 * `shortcut-registry.ts`, die Ausführung eines gesprochenen Befehls den `COMMANDS` des Hubs (ADR-0027); hier stehen
 * nur Name und Sprachbeispiel dazu. Tests halten alle drei zusammen (key-actions.test.ts, commands.test.ts am Hub).
 */
export interface KeyAction {
  /** Kürzel-ID aus der Registry; für die Fenster steht die erste für alle vier. */
  id: string;
  name: AppI18nKey;
  /** Satz, den die Befehlsleiste versteht. */
  say?: AppI18nKey;
}

export const KEY_ACTIONS: readonly KeyAction[] = [
  { id: "sessions.open", name: "app.key_sessions", say: "app.key_sessions_say" },
  { id: "approvals.next", name: "app.key_question", say: "app.key_question_say" },
  { id: "composer.focus", name: "app.key_answer", say: "app.key_answer_say" },
  { id: "view.new", name: "app.key_new", say: "app.key_new_say" },
  { id: "command.speak", name: "app.key_speak" },
  { id: "view.terminal", name: "app.key_terminal", say: "app.key_terminal_say" },
  { id: "view.vault", name: "app.key_notes", say: "app.key_notes_say" },
  { id: "list.toggle", name: "app.key_list", say: "app.key_list_say" },
  { id: "desk.open", name: "app.key_desk", say: "app.key_desk_say" },
  { id: "workspace.tile-1", name: "app.key_tile", say: "app.key_tile_say" },
  { id: "app.layout", name: "app.key_layout", say: "app.key_layout_say" },
  { id: "command.toggle", name: "app.key_search" },
  { id: "files.toggle", name: "app.key_files" },
  { id: "view.home", name: "app.key_home", say: "app.key_home_say" },
  { id: "stt.toggle", name: "app.key_dictate" },
  { id: "workspace.tile-swap-1", name: "app.key_swap" },
  { id: "workspace.tile-close", name: "app.key_close_tile" },
];

const BY_ID = new Map(KEY_ACTIONS.map((a) => [a.id, a]));

/** Fenster 1 bis 4 sind eine Fertigkeit, nicht vier. */
export const keyAction = (id: string): KeyAction | undefined => BY_ID.get(id.replace(/^(workspace\.tile(?:-swap)?)-[1-4]$/, "$1-1"));

/** Ein Schritt aus dem Befehlskatalog des Hubs, der dieselbe Aktion ausführt wie ein Kürzel. */
const SPOKEN: Record<string, string> = {
  "sessions.show": "sessions.open", "question.next": "approvals.next", "session.prompt": "composer.focus", "nav.open:new": "view.new",
  "nav.open:terminal": "view.terminal", "nav.open:vault": "view.vault", "nav.open:dashboard": "view.home", "list.show": "list.toggle",
  "desk.open": "desk.open", "tile.focus": "workspace.tile-1", "layout.next": "app.layout",
};
export const spokenAction = (step: { op: string; args: Record<string, unknown> }): string | undefined =>
  SPOKEN[step.op === "nav.open" ? `nav.open:${String(step.args.page)}` : step.op];

/** Beschriftung der Taste; für die Fenster der Bereich „Alt+1–4“. */
export function keyLabel(action: KeyAction): string {
  const label = shortcut(action.id)?.label ?? "";
  return action.id.startsWith("workspace.tile-") ? label.replace(/1$/, "1–4") : label;
}
