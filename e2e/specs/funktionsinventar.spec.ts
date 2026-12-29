import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { test, expect, cardAction, openHiddenPage } from "../support/fixtures.ts";
import { repoRoot, type TestHub } from "../support/hub.ts";

/**
 * EPIC-P43 T43.0 (AC-P43-1, Leitplanke E10): das Funktionsinventar als Gate.
 * Jede Zeile aus docs/funktionsinventar.md mit Nachweis „inventar“ hat hier
 * einen Eintrag, der die Funktion über ihren dokumentierten Weg erreicht —
 * am Handy, am Tablet und am PC. Ein Umbau ändert Weg und Eintrag im selben
 * Commit; ein Eintrag entfällt nur mit dokumentierter Nutzerentscheidung.
 *
 * Ein Eintrag ist ein `test.step` (sein Name trägt die ID); je Bereich und
 * Formfaktor läuft ein Test mit eigenem Hub, sonst kostete das Inventar das
 * Gate rund 200 Hub-Starts.
 */
type Form = "mobile" | "tablet" | "desktop";

interface Ctx {
  page: Page;
  hub: TestHub;
  form: Form;
  /** PC: Liste + Kacheln (ab 1280 px). */
  wide: boolean;
  sessionId: string;
  /** Die Session-Ansicht — am PC die erste Kachel. */
  s: Locator;
  /** Ein Tipp/Klick des dokumentierten Wegs; wird gegen die Obergrenze gezählt. */
  tap: (target: Locator) => Promise<void>;
}

interface Entry {
  id: string;
  name: string;
  /** Ohne Angabe: alle drei Formfaktoren. */
  forms?: readonly Form[];
  /** Ausgangspunkt: Start oder die geöffnete Session (Epic §3.1). Ein eigener Hash ist ein Deeplink. */
  from: "start" | "session" | `#/${string}`;
  /** Obergrenze der Interaktionen; Standard 3 (Epic §3.1). */
  max?: number;
  reach: (c: Ctx) => Promise<void>;
}

const PC: readonly Form[] = ["desktop"];
const TOUCH: readonly Form[] = ["mobile", "tablet"];

const dock = (c: Ctx, name: string) => c.page.locator(".dock").getByRole("button", { name, exact: true });
/** EPIC-P128 T128.23: Kopf der Übersicht und Kachelleiste sind ab Werk eingeklappt; der Schalter ist der Weg für jedes Gerät. */
const unfold = (c: Ctx, id: "overview-fold" | "toggle-layout") => c.tap(c.page.getByTestId(id));
/** EPIC-P43 T43.3: ein Ziel der globalen Navigation öffnen. Am PC steht jedes Ziel in der Leiste,
 * am Handy und Tablet liegen Sessions, Agenten, Wissen, System und Konto unter „Mehr“
 * (Nutzerentscheid 21.12.2026: Start, Dateibaum und Terminal stehen dort direkt im Dock). */
const nav = async (c: Ctx, name: string) => {
  if (!(await dock(c, name).isVisible())) {
    if (await openHiddenPage(c.page, name)) return;
    await c.tap(dock(c, "Mehr"));
  }
  await c.tap(dock(c, name));
};
/** EPIC-P43 T43.4: Chat, Änderungen, Befehle sind Reiter (Änderungen trägt eine Zahl); seit EPIC-P119 T119.1 auch Git und
 * Suche, immer. Wortgrenze statt Präfix: „Git“ darf nicht „GitLab“ treffen. */
const tab = (c: Ctx, name: string) => c.s.locator(".head-views").getByRole("button", { name: new RegExp(`^${name}(?:\\s|\\d|$)`) });
const more = async (c: Ctx, name: string) => {
  await views(c);
  await c.tap(c.s.locator(".subtabs-more-wrap > button"));
  await c.tap(c.s.getByRole("menu", { name: "Weitere Ansichten" }).getByRole("menuitem", { name, exact: true }));
};
/** ADR-0185: Aktionen, Zustand und Messwerte stehen im aufgeklappten Kopf. */
const menu = (c: Ctx) => c.s.locator(".head-title");
/** Schmal liegen die Ansichten hinter einem Knopf. */
const views = async (c: Ctx) => { const now = c.s.locator(".head-views-now"); if ((await now.isVisible()) && (await now.getAttribute("aria-expanded")) !== "true") await c.tap(now); };
/** dabe85d5: Ab 700 px öffnen ✦/Strg+K/Dock-Suche die Suchkarte statt des Dialogs;
 * unter 700 px (Handy) bleibt der Dialog. */
const auftragOderSuchkarte = (c: Ctx) => c.page.getByRole("dialog", { name: "Auftrag in Worten" }).or(c.page.locator(".command-card"));
/** dabe85d5: Ab 700 px öffnen Session-Ansichten eigene Karten — die fokussierte Karte ist das Ziel. */
const card = (c: Ctx) => c.wide ? c.page.locator(".tile.focused, .tile-grid.layout-1 > .tile") : c.s;
/** EPIC-P43 T43.5 (Regel 3): Kartenaktion — mit Maus beim Überfahren, auf Touch über das Menü „⋯“. */
const cardDo = async (c: Ctx, card: Locator, name: string) => {
  const inline = card.locator(".session-card-actions").getByRole("button", { name, exact: true });
  if (await inline.isVisible()) {
    await card.hover();
    return c.tap(inline);
  }
  await c.tap(card.locator(".row-menu-btn"));
  await c.tap(card.getByRole("menu").getByRole("menuitem", { name, exact: true }));
};
const settingsGroup = (name: string): Entry["reach"] => async (c) => {
  await nav(c, "Einstellungen");
  await expect(c.page.getByRole("heading", { name, exact: true }).first()).toBeVisible();
};
/** Composer sichtbar machen: in einer Kachel kann die Steuerung eingeklappt sein. Am PC mit Maus
 * fährt die Chatsteuerung zudem auf einen 22-px-Griff ein und erst beim Darüberfahren aus
 * (13-status-and-inventory.css, `.dock-stack[data-retract]`) — wie ein Mensch erst hinzeigen. */
const controls = async (c: Ctx) => {
  const show = c.s.getByRole("button", { name: "Steuerung einblenden" });
  if (await show.count()) await c.tap(show);
  const dock = c.s.locator(".dock-stack[data-retract]");
  if (await dock.count()) await dock.first().hover();
};

const GLOBAL: Entry[] = [
  { id: "G01", name: "Start", from: "#/einstellungen", reach: async (c) => { await c.tap(dock(c, "Start")); await expect(c.page.locator(".dashboard")).toBeVisible(); } },
  { id: "G02", name: "Neue Session", from: "start", reach: async (c) => { await c.tap(dock(c, "Neue Session")); await expect(c.page.getByRole("button", { name: "Starten" })).toBeVisible(); } },
  { id: "G04", name: "Entdeckt über den Chip „Gefunden“", from: "start", reach: async (c) => { await unfold(c, "overview-fold"); await c.tap(c.page.locator(".dashboard-summary").getByRole("button", { name: "Gefunden" })); await expect(c.page.locator(".discovery")).toBeVisible(); } },
  { id: "G05", name: "Medien", from: "start", reach: async (c) => { await nav(c, "Medien"); await expect(c.page).toHaveURL(/#\/medien$/); await expect(c.page.locator(".ui-empty").filter({ hasText: "nicht verfügbar" }).first()).toBeVisible(); } },
  // EPIC-P104 (#775): Die Analyse ist eine eigene Seite; die Fähigkeits-Chips stehen dort, der Medien-Hub führt die Registry-Reiter.
  { id: "G85", name: "Analyse", from: "start", reach: async (c) => { await nav(c, "Analyse"); await expect(c.page.locator(".media-caps")).toBeVisible(); } },
  { id: "G06", name: "Swarms", from: "start", reach: async (c) => { await nav(c, "Swarms"); await expect(c.page.getByTestId("swarms-pane").first()).toBeVisible(); } },
  { id: "G07", name: "Notizen", from: "start", reach: async (c) => { await nav(c, "Notizen"); await expect(c.page).toHaveURL(/#\/notizen$/); await expect(c.page.locator(".vault-pane, .vault-picker, .files-error, .empty").first()).toBeVisible({ timeout: 20_000 }); } },
  { id: "G08", name: "Automationen", from: "start", reach: async (c) => { await nav(c, "Automationen"); await expect(c.page.getByTestId("automations-pane")).toBeVisible(); } },
  { id: "G09", name: "Einstellungen: Darstellung (Erscheinungsbild, Akzent, Größe)", from: "start", reach: settingsGroup("Darstellung") },
  { id: "G10", name: "Einstellungen: Schrift", from: "start", reach: settingsGroup("Schrift") },
  { id: "G11", name: "Einstellungen: Vorschau", from: "start", reach: settingsGroup("Vorschau") },
  { id: "G12", name: "Einstellungen: Benachrichtigungen", from: "start", reach: settingsGroup("Benachrichtigungen") },
  { id: "G13", name: "Einstellungen: Geräte", from: "start", reach: settingsGroup("Geräte") },
  { id: "G14", name: "Einstellungen: Flotte", from: "start", reach: settingsGroup("Flotte") },
  { id: "G15", name: "Einstellungen: Dienste", from: "start", reach: settingsGroup("Dienste") },
  { id: "G16", name: "Einstellungen: Sicherheit & Verbindung", from: "start", reach: settingsGroup("Sicherheit & Verbindung") },
  {
    id: "G17",
    name: "Helles Erscheinungsbild",
    from: "start",
    reach: async (c) => {
      await nav(c, "Einstellungen");
      await c.tap(c.page.locator(".segmented").getByRole("button", { name: "Hell" }));
      await expect(c.page.locator("html")).toHaveAttribute("data-theme", "light");
     
    },
  },
  { id: "G18", name: "PC-Eingabe (Am PC eintippen)", from: "start", reach: async (c) => { await nav(c, "Einstellungen"); await c.tap(c.page.locator("[data-testid=pc-input] summary")); await expect(c.page.locator("[data-testid=pc-input]").locator(".desktop-page, [data-testid=desktop-setup], .desktop-head").first()).toBeVisible(); } },
  { id: "G19", name: "Freigaben-Seite (Deeplink)", from: "#/freigaben", reach: async (c) => { await expect(c.page.locator(".approval-queue, .approvals-pane, .empty, .ui-empty").first()).toBeVisible(); await expect(c.page).toHaveURL(/#\/freigaben$/); } },
  { id: "G20", name: "Provider-Status", from: "start", reach: async (c) => { await c.tap(c.page.locator(".nyx-button")); await c.tap(c.page.locator(".hub-status-details").getByRole("button", { name: "Provider-Status" })); await expect(c.page.locator(".status-page")).toBeVisible(); } },
  { id: "G59", name: "Provider-Status über „Mehr“", forms: TOUCH, from: "start", reach: async (c) => { if (c.wide) /* sidebar.ts: Provider-Status ist eine System-Seite und Vorgabe von „System“. */ await c.tap(dock(c, "System")); else { await c.tap(dock(c, "Mehr")); await c.tap(dock(c, "Provider-Status")); } await expect(c.page.locator(".status-page")).toBeVisible(); } },
  { id: "G60", name: "Suchen im Kopf", from: "start", reach: async (c) => { await c.tap(c.page.locator(".command-open")); await expect(auftragOderSuchkarte(c)).toBeVisible(); } },
  { id: "G21", name: "Benachrichtigungen (Glocke)", from: "start", reach: async (c) => { await c.tap(c.page.getByRole("button", { name: /^Benachrichtigungen/ }).first()); await expect(c.page.getByRole("dialog", { name: "Benachrichtigungen" })).toBeVisible(); } },
  { id: "G22", name: "Auftrag in Worten (Taste)", from: "start", reach: async (c) => { await c.tap(c.page.getByRole("button", { name: "Auftrag in Worten (Strg+K)" })); await expect(auftragOderSuchkarte(c)).toBeVisible(); } },
  { id: "G23", name: "Auftrag in Worten (Strg+K)", forms: PC, from: "start", reach: async (c) => { await c.page.keyboard.press("Control+k"); await expect(auftragOderSuchkarte(c)).toBeVisible(); } },
  { id: "G24", name: "Umschalter Projekte", from: "start", reach: async (c) => { await unfold(c, "overview-fold"); await c.tap(c.page.getByRole("tab", { name: "Projekte" })); await expect(c.page.locator(".project-card").first()).toBeVisible(); } },
  { id: "G25", name: "Umschalter Hosts", from: "start", reach: async (c) => { await unfold(c, "overview-fold"); await c.tap(c.page.getByRole("tab", { name: "Hosts" })); await expect(c.page.locator(".host-card").first()).toBeVisible(); } },
  { id: "G26", name: "Archiv", from: "start", reach: async (c) => { await unfold(c, "overview-fold"); await c.tap(c.page.locator(".dashboard-summary").getByRole("button", { name: /^Archiv/ })); await expect(c.page.locator(".dashboard-summary").getByRole("button", { name: "Aktive" })).toBeVisible(); } },
  { id: "G27", name: "Sessions filtern", from: "start", reach: async (c) => { await unfold(c, "overview-fold"); await c.page.getByLabel("Sessions filtern").fill("Inventar"); await expect(c.page.locator(".session-card")).toHaveCount(1); } },
  { id: "G28", name: "Session öffnen", from: "start", reach: async (c) => { await c.tap(c.page.locator(".session-card").filter({ hasText: "Inventar-Aufgabe" }).locator(".session-open")); await expect(c.page.locator(".head-name b").first()).toHaveText("Inventar-Aufgabe"); } },
  { id: "G29", name: "Karte: Repo-Graph", from: "start", reach: async (c) => { await cardDo(c, c.page.locator(".session-card").filter({ hasText: "Inventar-Aufgabe" }), "Repo-Graph"); await expect(c.page.locator(".graph-pane").first()).toBeVisible(); } },
  {
    id: "G30",
    name: "Karte: Anheften und Lösen",
    from: "start",
    reach: async (c) => {
      const card = c.page.locator(".session-card").filter({ hasText: "Füllsession 1" });
      await cardDo(c, card, "Anheften");
      await expect(c.page.getByRole("region", { name: "Angeheftet" })).toContainText("Füllsession 1");
      await cardAction(card, "Lösen");
      await expect(c.page.getByRole("region", { name: "Angeheftet" })).toHaveCount(0);
    },
  },
  {
    id: "G31",
    name: "Karte: Archivieren, Zurückholen, Löschen im Archiv",
    from: "start",
    reach: async (c) => {
      const card = c.page.locator(".session-card").filter({ hasText: "Füllsession 2" });
      await cardDo(c, card, "Archivieren");
      await expect(card).toHaveCount(0);
      await unfold(c, "overview-fold");
      await c.tap(c.page.locator(".dashboard-summary").getByRole("button", { name: /^Archiv/ }));
      await card.locator(".row-menu-btn").click();
      await expect(card.getByRole("menuitem", { name: "Löschen" })).toBeVisible();
      await card.locator(".row-menu-btn").click();
      await cardDo(c, card, "Zurückholen");
      // Nutzerentscheid 21.12.2026: das letzte Archiv-Stück zurückgeholt — die Übersicht zeigt
      // wieder die aktiven Sessions (früher: manuell über den Chip „Aktive“).
      await expect(card).toBeVisible();
      await expect(c.page.locator(".dashboard-summary").getByRole("button", { name: /^Archiv$/ })).toBeVisible();
    },
    // Drei Funktionen in einem Eintrag; auf Touch je zwei Tipps über „⋯“, dazu das Ausklappen des Kopfs.
    max: 6,
  },
  { id: "G32", name: "Verbindungsanzeige", from: "start", reach: async (c) => { await expect(c.page.locator(".topbar .conn-dot.live").first()).toBeVisible(); } },
  { id: "G33", name: "Marke führt zur Übersicht", from: "#/status", reach: async (c) => { await c.tap(c.page.locator(".brand-link").first()); await expect(c.page.locator(".dashboard")).toBeVisible(); } },
  { id: "G58", name: "Neue Session: Skill oder Agent wählen", from: "#/neu", reach: async (c) => { await c.page.getByLabel("Adapter").selectOption("opencode"); await expect(c.page.getByRole("button", { name: "+ Skill/Agent" })).toBeVisible(); } },
];

const SESSION: Entry[] = [
  { id: "S01", name: "Reiter Chat", from: "session", reach: async (c) => { await views(c); await c.tap(tab(c, "Chat")); await expect(c.s.locator(".tail-scroll").getByText(/Antwort auf: Inventar-Aufgabe/)).toBeVisible(); } },
  { id: "S02", name: "Chat: große Ausgaben filtern", from: "session", reach: async (c) => { await controls(c); await c.tap(c.s.getByTestId("chat-level-all")); await controls(c); await c.tap(c.s.getByTestId("hide-large-results")); await expect(c.s.getByTestId("hide-large-results")).toHaveAttribute("aria-pressed", "true"); }, max: 5 },
  { id: "S03", name: "Mehr: Bericht", from: "session", reach: async (c) => { await more(c, "Bericht"); await expect(card(c).locator(".kv-list").first()).toContainText("Dauer"); } },
  { id: "S04", name: "Reiter Änderungen (Diff und Bericht) — immer sichtbar, auch ohne Änderungen", from: "session", reach: async (c) => { await views(c); await c.tap(tab(c, "Änderungen")); await expect(card(c).locator("[data-testid=diff-review], .ui-empty").first()).toBeVisible(); } },
  { id: "S05", name: "Mehr: Graph", from: "session", reach: async (c) => { await more(c, "Graph"); await expect(card(c).locator(".graph-pane")).toBeVisible(); } },
  { id: "S07", name: "Mehr: GitLab", from: "session", reach: async (c) => { await more(c, "GitLab"); await expect(card(c).locator(".forge-panel")).toBeVisible(); } },
  { id: "S08", name: "Reiter Suche", from: "session", reach: async (c) => { await views(c); await c.tap(tab(c, "Suche")); await expect(card(c).locator(".search-pane")).toBeVisible(); } },
  // EPIC-P119 T119.1 (Nutzerwunsch 19.12.2026): „Git“ und „Suche“ stehen immer in der Leiste; „Datei“ (S06) ist in „Befehle“ aufgegangen.
  { id: "S91", name: "Reiter Git (Git-Graph)", from: "session", reach: async (c) => { await views(c); await c.tap(tab(c, "Git")); await expect(card(c).locator(".git-graph-pane")).toBeVisible(); } },
  { id: "S09", name: "Reiter Befehle (Code)", from: "session", reach: async (c) => { await views(c); await c.tap(tab(c, "Befehle")); await expect(card(c).locator(".code-pane")).toBeVisible(); } },
  { id: "S10", name: "Umgebung nur mit Workspace — ohne bleibt der Eintrag weg (Kleinkram-Regel 2)", from: "session", reach: async (c) => { await views(c); await c.tap(c.s.locator(".subtabs-more-wrap > button")); await expect(c.s.getByRole("menu", { name: "Weitere Ansichten" }).getByRole("menuitem", { name: "Umgebung", exact: true })).toHaveCount(0); } },
  { id: "S11", name: "Zurück zur Übersicht", forms: TOUCH, from: "session", reach: async (c) => { if (c.wide) await c.tap(dock(c, "Start")); else await c.tap(c.s.getByRole("button", { name: "Zur Übersicht" })); await expect(c.page.locator(".dashboard")).toBeVisible(); } },
  { id: "S12", name: "Stop", from: "session", reach: async (c) => { await c.tap(menu(c)); await expect(c.page.locator(".stop-btn").first()).toBeVisible(); await c.page.keyboard.press("Escape"); } },
  { id: "S13", name: "Menü: Umbenennen", from: "session", reach: async (c) => { await c.tap(menu(c)); await c.tap(c.s.locator(".head-actions").getByRole("button", { name: "Umbenennen" })); await expect(c.s.getByLabel("Neuer Titel")).toBeVisible(); } },
  { id: "S14", name: "Menü: Anheften", from: "session", reach: async (c) => { await c.tap(menu(c)); await expect(c.s.locator(".head-actions").getByRole("button", { name: "Anheften" })).toBeVisible(); } },
  { id: "S15", name: "Menü: Archivieren", from: "session", reach: async (c) => { await c.tap(menu(c)); await expect(c.s.locator(".head-actions").getByRole("button", { name: "Archivieren" })).toBeVisible(); } },
  { id: "S16", name: "Menü: Löschen", from: "session", reach: async (c) => { await c.tap(menu(c)); await expect(c.s.locator(".head-actions").getByRole("button", { name: "Löschen" })).toBeVisible(); } },
  { id: "S19", name: "Kopf: Projekt, Adapter, Modell, Host, Zustand, Arbeitsort", from: "session", reach: async (c) => { await expect(c.s.locator(".head")).toHaveAttribute("data-status", /.+/); await expect(c.s.locator(".head")).toHaveAttribute("data-connection", "live"); await c.tap(menu(c)); await expect(c.s.locator(".head-facts")).toContainText("claude"); await expect(c.s.locator(".workplace-badge")).toBeVisible(); await c.page.keyboard.press("Escape"); } },
  // EPIC-P43 T43.4: die Statuszeile zeigt nur Gemessenes; Kontextfenster und Kontingent stehen immer im Bericht.
  // Zwei Wege in einem Eintrag: ein Tipp zum Kopf, am Handy drei zum Bericht.
  { id: "S20", name: "Kopf aufgeklappt: Tokens, Kontext; Kontingent und Fenster im Bericht", from: "session", max: 4, reach: async (c) => { await c.tap(menu(c)); await expect(c.s.locator(".head-facts")).toContainText("Tokens"); await c.page.keyboard.press("Escape"); await more(c, "Bericht"); await expect(card(c).locator(".kv-list").first()).toContainText("Kontingent"); await expect(card(c).locator(".kv-list").first()).toContainText("Kontextfenster"); } },
  { id: "S21", name: "Composer: Antworten und Senden", from: "session", reach: async (c) => { await views(c); await c.tap(tab(c, "Chat")); await controls(c); await c.s.getByPlaceholder("Antworten…").fill("Inventar-Entwurf"); await expect(c.s.getByRole("button", { name: "Senden" })).toBeEnabled(); await c.s.getByPlaceholder("Antworten…").fill(""); } },
  { id: "S22", name: "Composer: Anhang", from: "session", reach: async (c) => { await views(c); await c.tap(tab(c, "Chat")); await controls(c); await expect(c.s.getByRole("button", { name: "Anhang hinzufügen" })).toBeVisible(); await expect(c.s.getByLabel("Dateien anhängen")).toBeAttached(); } },
  { id: "S23", name: "Composer: Eingabe maximieren", from: "session", reach: async (c) => { await views(c); await c.tap(tab(c, "Chat")); await controls(c); await c.tap(c.s.getByRole("button", { name: "Eingabe maximieren" })); await expect(c.s.getByRole("button", { name: "Eingabe verkleinern" })).toBeVisible(); } },
  { id: "S24", name: "Nyx-FAB: Spracheingabe", from: "session", reach: async (c) => { await views(c); await c.tap(tab(c, "Chat")); await expect(c.page.locator('[data-testid=nyx-fab]')).toBeVisible(); } },
  { id: "S25", name: "Composer: Verbessern", from: "session", reach: async (c) => { await views(c); await c.tap(tab(c, "Chat")); await controls(c); await c.tap(c.s.getByPlaceholder("Antworten…")); await expect(c.s.getByRole("button", { name: "Verbessern" })).toBeVisible(); } },
  { id: "S26", name: "Composer: Slash-Commands", from: "session", reach: async (c) => { await views(c); await c.tap(tab(c, "Chat")); await controls(c); await c.s.getByPlaceholder("Antworten…").fill("/"); await expect(c.s.getByRole("listbox", { name: "Commands" })).toBeVisible(); await c.s.getByPlaceholder("Antworten…").fill(""); } },
  { id: "S28", name: "Modus und Modell", from: "session", reach: async (c) => { await views(c); await c.tap(tab(c, "Chat")); await controls(c); await c.s.locator(".composer-input").first().focus(); await expect(c.s.locator(".session-configure")).toBeVisible(); } },
  { id: "S30", name: "Steuerung ein- und ausblenden", from: "session", reach: async (c) => { await views(c); await c.tap(tab(c, "Chat")); await controls(c); await c.tap(c.s.getByRole("button", { name: "Steuerung ausblenden" })); await expect(c.s.getByRole("button", { name: "Steuerung einblenden" })).toBeVisible(); } },
  { id: "S31", name: "Kopieren je Ereignis", from: "session", reach: async (c) => { await views(c); await c.tap(tab(c, "Chat")); await expect(c.s.locator(".tail-scroll").getByRole("button", { name: "Kopieren" }).first()).toBeAttached(); } },
  { id: "S32", name: "Dateibaum (Reiter Befehle)", from: "session", reach: async (c) => { await views(c); await c.tap(tab(c, "Befehle")); await c.tap(card(c).getByRole("button", { name: "Dateibaum öffnen" })); await expect(c.page.getByTestId("files-sidebar")).toBeVisible(); } },
  { id: "S33", name: "Browser-Arbeitsplatz", from: "session", reach: async (c) => { await c.page.evaluate((id) => { location.hash = `#/sessions/${id}/browser`; }, c.sessionId); await expect(c.page.getByTestId("browser-panel")).toBeVisible(); } },
  { id: "S34", name: "Graph in eigenes Fenster", forms: PC, from: "session", reach: async (c) => { await more(c, "Graph"); await expect(card(c).getByRole("button", { name: "Graph in eigenes Fenster" })).toBeVisible(); } },
  // EPIC-P42: Android-Testgeräte — Nachweis führt jetzt nach spec:device-setup.spec.ts (In-App-Setup, 2026-11-24).
  { id: "S66", name: "Android-Testgeräte in eigenes Fenster", forms: PC, from: "session", reach: async (c) => { await more(c, "Geräte"); await expect(c.page.getByRole("button", { name: "Geräte in eigenes Fenster" })).toBeVisible(); } },
];

const DESKTOP: Entry[] = [
  { id: "P01", name: "Layoutwahl (sechs Layouts)", forms: PC, from: "session", reach: async (c) => { await unfold(c, "toggle-layout"); await expect(c.page.locator(".tile-layout-btn")).toHaveCount(7); await c.tap(c.page.getByRole("button", { name: "Zwei nebeneinander" })); await expect(c.page.locator(".tile")).toHaveCount(2); } },
  { id: "P02", name: "Kachel-Aktionen: Fokus, Tauschen, Layout, Schließen", forms: PC, from: "session", reach: async (c) => { await unfold(c, "toggle-layout"); const bar = c.page.getByRole("group", { name: "Kachel-Aktionen" }); for (const name of ["‹ Fokus", "Fokus ›", "⇄ Tauschen", "⟳ Layout", "✕ Schließen"]) await expect(bar.getByRole("button", { name })).toBeVisible(); } },
  { id: "P03", name: "Liste einklappen", forms: PC, from: "session", reach: async (c) => { await c.tap(c.page.locator(".tile-list-toggle")); await expect(c.page.locator(".split.list-collapsed")).toBeVisible(); } },
  { id: "P04", name: "Tastaturhinweise", forms: PC, from: "session", reach: async (c) => { await c.page.keyboard.press("Shift+Slash"); await expect(c.page.locator(".cheatsheet")).toBeVisible(); await expect(c.page.locator(".cheatsheet-key").filter({ hasText: /^Alt\+1–4$/ })).toBeVisible(); await c.page.keyboard.press("Escape"); } },
  { id: "P05", name: "Kachel in eigenes Fenster (Taste)", forms: PC, from: "session", reach: async (c) => { await c.tap(menu(c)); await expect(c.page.locator(".head-actions").getByRole("button", { name: "Eigenes Fenster" })).toBeVisible(); await c.page.keyboard.press("Escape"); } },
  { id: "P06", name: "Kachel am Griff herausziehen", forms: PC, from: "session", reach: async (c) => { await expect(c.page.locator('[data-tile="1"] .tile-grip')).toBeVisible(); } },
  { id: "P07", name: "Kachel schließen", forms: PC, from: "session", reach: async (c) => { await c.tap(c.page.getByRole("button", { name: "Kachel 1 schließen" })); await expect(c.page.locator(".tile-empty")).toContainText("Session links wählen"); } },
  { id: "P08", name: "Hub-Status", forms: PC, from: "session", reach: async (c) => { await c.tap(c.page.locator(".nyx-button")); const bar = c.page.getByRole("status", { name: "Hub-Status" }); await expect(bar).toContainText("verbunden"); await expect(bar.locator(".status-focus")).toContainText("Inventar-Aufgabe"); } },
  { id: "P09", name: "Werkzeugseite in der Detailspalte: eigenes Fenster und Schließen", forms: PC, from: "#/einstellungen", reach: async (c) => { const pane = c.page.locator(".tool-pane"); await expect(pane.getByRole("button", { name: "In eigenem Fenster öffnen" })).toBeVisible(); await c.tap(pane.locator(".tool-pane-close")); await expect(pane).toHaveCount(0); } },
  { id: "P10", name: "Ansichten im Kachelkopf", forms: PC, from: "session", reach: async (c) => {
      // EPIC-P119 T119.1: Chat, Änderungen, Git, Suche, Befehle und „Mehr“ stehen immer im Kachelkopf.
      const rail = c.s.locator(".head .head-views-list");
      for (const name of [/^Chat/, /^Änderungen/, /^Git$/, /^Suche$/, /^Befehle/]) await expect(rail.getByRole("button", { name })).toBeVisible();
      await expect(rail.getByRole("button")).toHaveCount(6);
      await expect(rail.locator(".subtabs-more-wrap > button")).toBeVisible();
    },
  },
  { id: "P11", name: "Strg-Klick öffnet eine weitere Kachel", forms: PC, from: "session", reach: async (c) => { await unfold(c, "toggle-layout"); await c.tap(c.page.getByRole("button", { name: "Zwei nebeneinander" })); await c.page.locator(".split-list .session-card").filter({ hasText: "Füllsession 3" }).locator(".session-open").click({ modifiers: ["Control"] }); await expect(c.page.locator(".tile")).toHaveCount(2); } },
];

const GROUPS: { title: string; entries: Entry[] }[] = [
  { title: "Global", entries: GLOBAL },
  { title: "Session", entries: SESSION },
  { title: "PC-Arbeitsfläche", entries: DESKTOP },
];

const DOC = resolve(repoRoot, "docs/funktionsinventar.md");

/** Zeilen der Inventar-Tabellen: `| G01 | … | inventar |` bzw. `| X01 | … | spec:name.spec.ts |`,
 * Nachweis auch als Liste `spec:a.spec.ts, b.spec.ts` (eine Funktion, mehrere Specs — jede muss existieren). */
function docRows(): { id: string; proof: string }[] {
  return readFileSync(DOC, "utf8")
    .split("\n")
    .map((line) => /^\|\s*([A-Z]\d{2})\s*\|.*\|\s*([^|]+?)\s*\|\s*$/.exec(line))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ id: m[1]!, proof: m[2]! }));
}

test.describe("Funktionsinventar (EPIC-P43 T43.0, AC-P43-1)", () => {
  test("Dokument und Spec führen dieselben Einträge; fremde Nachweise existieren @desktop", () => {
    const rows = docRows();
    const here = GROUPS.flatMap((g) => g.entries.map((e) => e.id)).sort();
    expect(new Set(here).size, "doppelte ID im Spec").toBe(here.length);
    expect(rows.filter((r) => r.proof === "inventar").map((r) => r.id).sort()).toEqual(here);
    for (const row of rows.filter((r) => r.proof !== "inventar")) {
      // BUG-0343: eine Funktion kann mehrere Specs als Nachweis führen (S82: Bild + Chat-Link, P85).
      const files = /^spec:(.+)$/.exec(row.proof)?.[1]?.split(",").map((f) => f.trim()) ?? [];
      expect(files.length > 0 && files.every((f) => /^[\w.-]+\.spec\.ts$/.test(f)), `${row.id}: Nachweis „${row.proof}“ ist weder „inventar“ noch „spec:<datei>[, <datei>]“`).toBe(true);
      for (const file of files) expect(existsSync(resolve(repoRoot, "e2e/specs", file)), `${row.id}: ${file} fehlt`).toBe(true);
    }
  });

  for (const group of GROUPS) {
    test(`${group.title}: jeder Eintrag ist über seinen Weg erreichbar @tablet @desktop`, async ({ app, hub }, testInfo) => {
      // Die PC-Arbeitsfläche gibt es erst ab 1280 px: Handy- und Tablet-Projekt prüfen sie mit erzwungener
      // Breite (wie layout-desktop.spec.ts), statt den Bereich dort sichtbar zu überspringen.
      const pcOnly = group.entries.every((e) => e.forms === PC);
      if (pcOnly) {
        await app.setViewportSize({ width: 1440, height: 900 });
        await app.reload();
      }
      const form: Form = pcOnly || testInfo.project.name === "desktop" ? "desktop" : testInfo.project.name === "tablet" ? "tablet" : "mobile";
      const entries = group.entries.filter((e) => !e.forms || e.forms.includes(form));
      test.setTimeout(30_000 + entries.length * 12_000);

      await app.addInitScript(() => {
        if (window.top !== window || window.name !== "inventar-reset") return;
        window.name = "";
        const token = localStorage.getItem("ancientvoid.token");
        localStorage.clear();
        sessionStorage.clear();
        if (token) localStorage.setItem("ancientvoid.token", token);
        // Harness-Defaults nach dem Clear wiederherstellen (siehe signIn).
        localStorage.setItem("ancientvoid.language", "de");
        localStorage.removeItem("ancientvoid.e2e.depth3d");
        localStorage.setItem("ancientvoid.depth3d", "0");
        localStorage.setItem("ancientvoid.e2e.fold", "product");
        for (const key of ["ancientvoid.tileBarFolded", "ancientvoid.overview.headOpen"]) localStorage.removeItem(key);
      });
      const sessionId = await hub.createSession({ adapter: "claude", prompt: "Inventar-Aufgabe" });
      for (const n of [1, 2, 3, 4]) await hub.createSession({ adapter: "opencode", prompt: `Füllsession ${n}` });
      await hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "alle Sessions bereit");
      const wide = await app.evaluate(() => matchMedia("(min-width: 700px) and (min-height: 521px)").matches);

      const failures: string[] = [];
      for (const entry of entries) {
        await test.step(`${entry.id} ${entry.name}`, async () => {
          let taps = 0;
          const c: Ctx = {
            page: app,
            hub,
            form,
            wide,
            sessionId,
            s: wide ? app.locator('.tile[data-tile="1"]') : app.locator(".session-live"),
            tap: async (target) => {
              taps += 1;
              await target.click({ timeout: 10_000 });
            },
          };
          const hash = entry.from === "start" ? "#/" : entry.from === "session" ? `#/sessions/${sessionId}` : entry.from;
          // Jeder Eintrag beginnt mit frischem Gerätezustand (Filter, Layout, offene Seitenleisten). Geleert wird
          // erst im neuen Dokument (Init-Skript oben): die alte Seite kann sonst noch nachspeichern, etwa die
          // Dateibaum-Quelle des vorigen Eintrags, und der Drawer stünde wieder offen.
          await app.evaluate(() => {
            window.name = "inventar-reset";
          });
          await app.goto(`${hub.origin}/?inventar=${entry.id}${hash}`);
          if (entry.from === "session") await expect(c.s.locator(".head")).toBeVisible();
          else if (entry.from === "start") await expect(app.locator(".dashboard")).toBeVisible();
          // Sammeln statt beim ersten Abbruch enden: der Lauf nennt jede fehlende Funktion.
          try {
            await entry.reach(c);
            if (taps > (entry.max ?? 3)) failures.push(`${entry.id} ${entry.name}: ${taps} Interaktionen, erlaubt ${entry.max ?? 3}`);
          } catch (err) {
            failures.push(`${entry.id} ${entry.name}: ${(err instanceof Error ? err.message : String(err)).split("\n").slice(0, 12).join(" ")}`);
          }
        });
      }
      expect(failures, "nicht erreichbare Funktionen").toEqual([]);
    });
  }
});
