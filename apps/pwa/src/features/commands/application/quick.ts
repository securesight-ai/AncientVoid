import { t, matchForms, type I18nKey } from "../../../shared/i18n/index.ts";
import type { CommandsListPage } from "../domain/list-page.ts";
import { projectName } from "../domain/project-name.ts";
import { tCommands, type CommandsI18nKey } from "../i18n.ts";

/**
 * EPIC-P43 T43.6: Schnellsuche im Befehlsfeld — Springen zu Sessions, Projekten, Dateien, Werkzeugen und
 * Befehlen. Kein eigener Index: Sessions und Projekte sind die Listen, die die App ohnehin lädt; „Dateien“
 * ist die bestehende Codesuche der offenen Session. Reine Funktion, damit Reihenfolge und Treffer testbar sind.
 * EPIC-P51 T51.11: bewusste Grenze — Sprungziele unterhalb der Werkzeug-/Session-Ebene (einzelne Notizen,
 * Graph/Galaxie, Host-Detail) sind keine eigenen Treffer; sie liegen einen Sprung + einen Tap entfernt
 * (dokumentiert im Funktionsinventar G64).
 */
export type QuickKind = "session" | "projekt" | "datei" | "werkzeug" | "befehl" | "quelle" | "statusnotiz";

type QuickLayer = "sessions" | "desk";

export type QuickTarget =
  | { kind: "quelle"; hash: string; view?: "forge" }
  | { kind: "statusnotiz"; sessionId: string; hostId: string | null }
  | { kind: "session"; sessionId: string; hostId: string | null }
  | { kind: "projekt"; path: string }
  | { kind: "datei"; sessionId: string; hostId: string | null; text: string }
  /** `hash` setzt den Ziel-Hash direkt — für Aliase wie `#/gefunden` (EPIC-P47 §3.4). */
  | { kind: "werkzeug"; page: CommandsListPage; hash?: string }
  /** Öffnet etwas über oder neben dem Arbeitsplatz statt einer Seite. */
  | { kind: "ebene"; layer: QuickLayer }
  | { kind: "befehl"; text: string };

export interface QuickItem {
  kind: QuickKind;
  label: string;
  detail: string;
  target: QuickTarget;
}

export interface QuickSources {
  sessions: readonly { id: string; title?: string | null; project: string; hostId?: string | null; archived?: boolean }[];
  sourceRefs?: readonly { label: string; excerpt: string | null; hash: string | null; view?: "forge" }[];
  notes?: readonly { sessionId: string; hostId: string | null; text: string }[];
  projects: readonly { path: string; name: string }[];
  /** Ab 1280 px: nur dort gibt es weitere Bildschirme. */
  desks?: boolean;
  /** Die gerade offene Session — nur dann gibt es den Sprung in ihre Dateien. */
  here: { sessionId: string; hostId: string | null } | null;
}

// Katalogschlüssel — Anzeige erfolgt über t() (EPIC-P61 T61.9).
export const QUICK_KIND_LABEL: Record<QuickKind, CommandsI18nKey> = {
  quelle: "commands.kind_quelle",
  statusnotiz: "commands.kind_statusnotiz",
  session: "commands.kind_session",
  projekt: "commands.kind_projekt",
  datei: "commands.kind_dateien",
  werkzeug: "commands.kind_werkzeug",
  befehl: "commands.kind_befehl",
};

// EPIC-P61 T61.9: Label-Katalogschlüssel — Anzeige über t(), Match über beide Sprachen.
const TOOLS: readonly ({ key: I18nKey } & ({ page: CommandsListPage; hash?: string } | { layer: QuickLayer }))[] = [
  { page: "dashboard", key: "quick.tool_start" },
  { page: "new", key: "common.new_session" },
  { page: "approvals", key: "common.approvals" },
  { page: "swarms", key: "app.swarms" },
  // EPIC-P47 §3.4: kein eigener Page mehr — der Sprung geht über den Alias auf den Übersichtszustand.
  { page: "dashboard", key: "quick.tool_discovered", hash: "#/gefunden" },
  { page: "media", key: "common.media" },
  { page: "vault", key: "common.notes" },
  { page: "automationen", key: "common.automations" },
  { page: "settings", key: "common.settings" },
  { page: "status", key: "common.provider_status" },
  { page: "pc", key: "desktop.pc" },
  { page: "statistics", key: "common.metrics" },
  { page: "terminal", key: "common.terminal" },
  // EPIC-P128 T128.2: in der Seitenleiste ab Werk verborgen — die Suche bleibt der Weg dorthin.
  { page: "fabric", key: "quick.tool_fabric" },
  { page: "analyse", key: "quick.tool_analyse" },
  { page: "releasenotes", key: "quick.tool_releasenotes" },
  { page: "pentest", key: "quick.tool_pentest" },
  // Die Leiste nennt die Seite „Statistik“, die Suche bisher nur „Metriken“ — beide Wörter finden sie.
  { page: "statistics", key: "quick.tool_statistics" },
  { page: "mockups", key: "mockups.title" },
  // EPIC-P110: das Netz-Cockpit — wie die anderen Werkzeuge ab Werk nur über die Suche oder nach dem Einblenden.
  { page: "netz", key: "quick.tool_netz" },
  { layer: "sessions", key: "quick.tool_sessions" },
  { layer: "desk", key: "quick.tool_desk" },
];

export const COMMANDS: readonly I18nKey[] = [
  "quick.cmd_show_waiting",
  "quick.cmd_start_codex",
  "quick.cmd_answer_there",
  "quick.cmd_correct_text",
];

const PER_KIND = 5;
const base = projectName;
const norm = (s: string) => s.toLocaleLowerCase("de-DE");

/** Rang eines Treffers: Wortanfang vor Teilstring; -1 = kein Treffer. */
function rank(hay: string, q: string): number {
  const h = norm(hay);
  const i = h.indexOf(q);
  if (i < 0) return -1;
  return i === 0 ? 0 : /[\s/·:._-]/.test(h[i - 1] ?? "") ? 1 : 2;
}

/** Bester Rang über alle Sprachformen — Muscle-Memory bleibt in beiden Sprachen erhalten (T61.9). */
function rankForms(key: I18nKey, q: string): number {
  let best = -1;
  for (const form of matchForms(key)) {
    const r = rank(form, q);
    if (r >= 0 && (best < 0 || r < best)) best = r;
  }
  return best;
}

export function quickMatches(query: string, src: QuickSources): QuickItem[] {
  const q = norm(query.trim());
  if (!q) return [];
  const pick = <T>(
    list: readonly T[],
    text: (x: T) => string,
    item: (x: T) => QuickItem,
    rankOf: (x: T) => number = (x) => rank(text(x), q),
  ): QuickItem[] =>
    list
      .map((x, order) => ({ x, order, r: rankOf(x) }))
      .filter((m) => m.r >= 0)
      .sort((a, b) => a.r - b.r || a.order - b.order)
      .slice(0, PER_KIND)
      .map((m) => item(m.x));

  const sessions = pick(
    src.sessions.filter((s) => !s.archived),
    (s) => `${s.title ?? ""} ${base(s.project)}`,
    (s) => ({
      kind: "session",
      label: s.title ?? base(s.project),
      detail: base(s.project),
      target: { kind: "session", sessionId: s.id, hostId: s.hostId ?? null },
    }),
  );
  const projects = pick(
    src.projects,
    (p) => p.name,
    (p) => ({
      kind: "projekt",
      label: p.name,
      detail: tCommands("commands.new_session_here"),
      target: { kind: "projekt", path: p.path },
    }),
  );
  const files: QuickItem[] =
    src.here && q.length >= 2
      ? [
          {
            kind: "datei",
            label: tCommands("commands.search_files", { q: query.trim() }),
            detail: tCommands("commands.open_session"),
            target: {
              kind: "datei",
              sessionId: src.here.sessionId,
              hostId: src.here.hostId,
              text: query.trim(),
            },
          },
        ]
      : [];
  const tools = pick(
    src.desks ? TOOLS : TOOLS.filter((x) => !("layer" in x && x.layer === "desk")),
    (x) => t(x.key),
    (x) => ({
      kind: "werkzeug" as const,
      label: t(x.key),
      detail: tCommands("commands.open"),
      target: "layer" in x ? { kind: "ebene" as const, layer: x.layer } : { kind: "werkzeug" as const, page: x.page, ...(x.hash ? { hash: x.hash } : {}) },
    }),
    (x) => rankForms(x.key, q),
  );
  const commands = pick(
    COMMANDS,
    (c) => t(c),
    (c) => ({
      kind: "befehl" as const,
      label: t(c),
      detail: tCommands("commands.add_as_command"),
      target: { kind: "befehl", text: t(c).replace(/…/g, "").replace(/: $/, ": ") },
    }),
    (c) => rankForms(c, q),
  );
  const refs = pick(
    (src.sourceRefs ?? []).filter((s) => s.hash),
    (s) => `${s.label} ${s.excerpt ?? ""}`,
    (s) => ({
      kind: "quelle",
      label: s.label,
      detail: tCommands("commands.view_source"),
      target: { kind: "quelle", hash: s.hash!, ...(s.view ? { view: s.view } : {}) },
    }),
  );
  const notes = pick(
    src.notes ?? [],
    (s) => s.text,
    (s) => ({
      kind: "statusnotiz",
      label: s.text,
      detail: tCommands("commands.own_note_device"),
      target: { kind: "statusnotiz", sessionId: s.sessionId, hostId: s.hostId },
    }),
  );
  return [...refs, ...notes, ...sessions, ...projects, ...files, ...tools, ...commands];
}
