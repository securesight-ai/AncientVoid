import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { URL } from "node:url";
import { load } from "js-yaml";
import { DRIFT_MARKER, DRIFT_TITLE, epicTokens, githubGraphql, parseExceptions, parseFrontmatter, runAudit } from "./issue-audit.mjs";

const NOW = new Date("2026-11-30T20:00:00Z");
const vor = (tage) => new Date(NOW.getTime() - tage * 86_400_000).toISOString();
const ISSUE = (n) => `https://github.com/a/b/issues/${n}`;
const PULL = (n) => `https://github.com/a/b/pull/${n}`;
const kommentar = (tage) => ({ event: "commented", created_at: vor(tage) });

const akte = (id, status, forge = "", created = "2026-11-20") => `---\nid: BUG-${id}\nslug: x\nstatus: ${status}\nforge: "${forge}"   # GitHub-Issue- oder PR-URL\ncreated: ${created}\n---\n\n# BUG-${id} — x\n`;
const ohneFrontmatter = (id, status) => `# BUG-${id} — x\n\n**Status:** ${status} · **Schweregrad:** S1 · **Bereich:** pwa\n`;
const indexZeile = (id, status, forge) => `| [BUG-${id}](bug-${id}-x.md) | Titel | ${status} | S1 | pwa | ${forge} |`;
const epic = (phase, status, { tracker = "", offen = [], ohneStatus = false } = {}) => `# EPIC-${phase} — x\n\n${ohneStatus ? "Kein Status." : `**Status:** ${status} · **Phase:** ${phase}${tracker ? ` · **Tracker:** [#${tracker}](${ISSUE(tracker)})` : ""}`}\n\n## Aufgaben\n\n${offen.length ? offen.map((t) => `- [ ] ${t}`).join("\n") : "- [x] alles erledigt"}\n`;
const issue = (number, state, title, extra = {}) => ({ number, state, title, body: "Body", created_at: vor(1), updated_at: vor(1), node_id: `NODE_${number}`, ...extra });
const pull = (number, title) => ({ number, title, body: "" });
const funde = (report, klasse) => report.findings.filter((f) => f.klasse === klasse);

// Fake-API mit Routen statt Aufruf-Ketten: Reihenfolge und Anzahl der GETs sind frei.
function fakeApi({ issues = [], pulls = [], timelines = {} } = {}) {
  const calls = [];
  const page = (path) => Number(path.match(/page=(\d+)$/)?.[1] ?? 1);
  const seite = (quelle, n) => (typeof quelle === "function" ? quelle(n) : n === 1 ? quelle : []);
  const api = vi.fn(async (method, path, body) => {
    calls.push([method, path, body]);
    if (method !== "GET") return { number: Number(path.match(/issues\/(\d+)/)?.[1] ?? 900), node_id: "NODE_900" };
    if (path.startsWith("issues?state=all")) return seite(issues, page(path));
    if (path.startsWith("pulls?state=open")) return seite(pulls, page(path));
    const timeline = path.match(/^issues\/(\d+)\/timeline/);
    if (timeline) return seite(timelines[timeline[1]] ?? [], page(path));
    throw Object.assign(new Error(`unexpected ${method} ${path}`), { status: 404 });
  });
  api.calls = calls;
  return api;
}
const schreibzugriffe = (api) => api.mock.calls.filter(([method]) => method !== "GET");
// GraphQL-Fake: Stand-Abfrage (lastEditedAt) je Issue; Mutation (Pinnen) gelingt oder scheitert kontrolliert.
function graphqlFake({ lastEdited = {}, pinFehler, isPinned = true } = {}) {
  return vi.fn(async (query, variables) => {
    if (query.startsWith("mutation")) {
      if (pinFehler) throw new Error(pinFehler);
      return { pinIssue: { issue: { isPinned: true } } };
    }
    if (query.includes("isPinned")) return { node: { isPinned } };
    return { repository: { issue: { lastEditedAt: lastEdited[variables.number] ?? null } } };
  });
}

let root;
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "issue-audit-"));
});
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

let welt = 0;
async function audit({ bugs = {}, readme, epics = {}, issues = [], pulls = [], timelines = {}, lastEdited = {}, ausnahmen, graphql, ...override } = {}) {
  const dir = join(root, `welt-${welt++}`);
  for (const sub of ["bugs", "epics", "docs"]) mkdirSync(join(dir, sub), { recursive: true });
  for (const [name, text] of Object.entries(bugs)) writeFileSync(join(dir, "bugs", `bug-${name}-x.md`), text);
  writeFileSync(join(dir, "bugs", "README.md"), readme ?? "# Bugs\n\n## Index\n\n| ID | Titel | Status | Schwere | Bereich | Forge |\n|---|---|---|---|---|---|\n");
  for (const [name, text] of Object.entries(epics)) writeFileSync(join(dir, "epics", `EPIC-${name}-x.md`), text);
  if (ausnahmen !== undefined) writeFileSync(join(dir, "docs", "issues.md"), ausnahmen);
  const api = fakeApi({ issues, pulls, timelines });
  const options = { bugsDir: join(dir, "bugs"), bugsReadme: join(dir, "bugs", "README.md"), epicsDir: join(dir, "epics"), issuesDoc: join(dir, "docs", "issues.md"), now: NOW, repository: "a/b", graphql: graphql === undefined ? graphqlFake({ lastEdited }) : graphql, dryRun: true, ...override };
  return { api, options, report: await runAudit(api, options) };
}

describe("Klasse a — Epic abgeschlossen, Tracker-Issue offen", () => {
  const fertig = { "P72": epic("P72", "abgeschlossen 2026-11-21") };
  it("meldet ein abgeschlossenes Epic mit offenem Tracker-Issue — im Schattenbetrieb nur als Meldung", async () => {
    const { api, report } = await audit({ epics: fertig, issues: [issue(6, "open", "EPIC-P72: Skill-Pflege"), issue(7, "closed", "EPIC-P72: alt")] });
    expect(funde(report, "a")).toEqual([{ klasse: "a", schluessel: "EPIC-P72", detail: "Issue #6 offen — würde geschlossen (Schattenbetrieb)" }]);
    expect(schreibzugriffe(api)).toEqual([]);
  });
  it("meldet nichts bei geschlossenem Tracker-Issue, offenem Epic oder offener Checkliste", async () => {
    const offen = { ...fertig, "P73": epic("P73", "abgeschlossen", { offen: ["T73.1"] }), "P74": epic("P74", "in Umsetzung") };
    const { report } = await audit({ epics: offen, issues: [issue(6, "closed", "EPIC-P72: Skill-Pflege"), issue(8, "open", "EPIC-P73: x"), issue(9, "open", "EPIC-P74: y")] });
    expect(funde(report, "a")).toEqual([]);
  });
  it("nimmt das Epic-Token wörtlich: P91 ist nicht P9, P4.5 ist nicht P4", async () => {
    expect([...epicTokens("EPIC-P91 — Dark Factory, Bezug EPIC-P4.5 und AIEPIC-P7")]).toEqual(["P91", "P4.5"]);
    const { report } = await audit({ epics: { "P9": epic("P9", "abgeschlossen"), "P4": epic("P4", "abgeschlossen") }, issues: [issue(6, "open", "EPIC-P91: x"), issue(7, "open", "EPIC-P4.5: y")] });
    expect(funde(report, "a")).toEqual([]);
  });
  it("schließt nicht, solange ein Epic derselben Phase offen ist (Doppel-ID wie EPIC-P91)", async () => {
    const { api, report } = await audit({ epics: { "P91-loops": epic("P91", "abgeschlossen"), "P91-strom": epic("P91", "Planungsentwurf") }, issues: [issue(6, "open", "EPIC-P91 — x")], autoClose: true });
    expect(funde(report, "a")).toEqual([]);
    expect(schreibzugriffe(api)).toEqual([]);
  });
  it("schließt mit Evidenz-Kommentar und Re-Open-Weg, wenn kein offener PR das Epic führt", async () => {
    const graphql = vi.fn();
    const { api, report } = await audit({ epics: fertig, issues: [issue(6, "open", "EPIC-P72: Skill-Pflege")], pulls: [pull(11, "fix: EPIC-P9 nachgezogen")], autoClose: true, dryRun: false, runUrl: "https://github.com/a/b/actions/runs/42", graphql });
    expect(report.actions.geschlossen).toEqual([{ nummer: 6, epic: "EPIC-P72" }]);
    expect(funde(report, "a")).toEqual([]);
    const evidenz = api.mock.calls.find(([method, path]) => method === "POST" && path === "issues/6/comments")[2].body;
    expect(evidenz).toContain("Automatisch geschlossen (EPIC-P94 T94.5)");
    expect(evidenz).toContain("EPIC-P72");
    expect(evidenz).toContain("Statuszeile: „abgeschlossen 2026-11-21“");
    expect(evidenz).toContain("Checkliste abgearbeitet");
    expect(evidenz).toContain("kein offener PR mit Bezug");
    expect(evidenz).toContain("gh issue reopen 6");
    expect(evidenz).toContain("(docs/issues.md)");
    expect(evidenz).toContain("https://github.com/a/b/actions/runs/42");
    expect(api.mock.calls.find(([method, path]) => method === "PATCH" && path === "issues/6")).toEqual(["PATCH", "issues/6", { state: "closed", state_reason: "completed" }]);
  });
  it("lässt das Tracker-Issue offen, solange ein offener PR das Epic im Titel führt", async () => {
    const { api, report } = await audit({ epics: fertig, issues: [issue(6, "open", "EPIC-P72: Skill-Pflege")], pulls: [pull(12, "F p72: Nacharbeit (EPIC-P72)")], autoClose: true, dryRun: false });
    expect(funde(report, "a")).toEqual([{ klasse: "a", schluessel: "EPIC-P72", detail: "Issue #6 offen — offener PR #12 mit Epic-Bezug, bleibt offen" }]);
    expect(api.mock.calls.some(([method, path]) => method !== "GET" && path.startsWith("issues/6"))).toBe(false);
  });
  it("holt offene PRs paginiert, bevor etwas geschlossen wird", async () => {
    const viele = Array.from({ length: 100 }, (_, i) => pull(1000 + i, "unbezogen"));
    const { api, report } = await audit({ epics: fertig, issues: [issue(6, "open", "EPIC-P72: x")], pulls: (page) => (page === 1 ? viele : [pull(12, "EPIC-P72 nacharbeit")]), autoClose: true, dryRun: false });
    expect(api.mock.calls.some(([, path]) => path === "pulls?state=open&per_page=100&page=2")).toBe(true);
    expect(funde(report, "a").map((f) => f.detail)).toEqual(["Issue #6 offen — offener PR #12 mit Epic-Bezug, bleibt offen"]);
    expect(api.mock.calls.some(([method, path]) => method !== "GET" && path.startsWith("issues/6"))).toBe(false);
  });
  it("zählt ein Epic ohne Statuszeile nie als abgeschlossen, auch bei leerer Checkliste", async () => {
    const { api, report } = await audit({ epics: { "P72": epic("P72", "", { ohneStatus: true }) }, issues: [issue(6, "open", "EPIC-P72: x")], autoClose: true, dryRun: false });
    expect(funde(report, "a")).toEqual([]);
    expect(funde(report, "f").map((f) => f.detail)).toEqual(["keine Statuszeile"]);
    expect(api.mock.calls.some(([method, path]) => method !== "GET" && path.startsWith("issues/6"))).toBe(false);
  });
  it("schreibt im Schattenbetrieb nie an einem Tracker-Issue; dry-run schreibt auch mit autoClose nichts", async () => {
    const schatten = await audit({ epics: fertig, issues: [issue(6, "open", "EPIC-P72: x")], autoClose: false, dryRun: false });
    expect(schatten.report.actions.geschlossen).toEqual([]);
    expect(schatten.api.mock.calls.filter(([method, path]) => method !== "GET" && path.startsWith("issues/6"))).toEqual([]);
    const probelauf = await audit({ epics: fertig, issues: [issue(6, "open", "EPIC-P72: x")], autoClose: true, dryRun: true });
    expect(probelauf.report.actions.geschlossen).toEqual([{ nummer: 6, epic: "EPIC-P72" }]);
    expect(schreibzugriffe(probelauf.api)).toEqual([]);
  });
});

describe("Klassen b und c — Akte gegen Issue", () => {
  it("b: Akte open/in-progress, Issue geschlossen — über den Titel oder über forge:", async () => {
    const { report } = await audit({ bugs: { "0001": akte("0001", "open"), "0002": akte("0002", "in-progress", ISSUE(440)) }, issues: [issue(3, "closed", "BUG-0001: x"), issue(440, "closed", "BUG-0290 — Chat-Link")] });
    expect(funde(report, "b")).toEqual([{ klasse: "b", schluessel: "BUG-0001", detail: "Akte open, Issue #3 geschlossen" }, { klasse: "b", schluessel: "BUG-0002", detail: "Akte in-progress, Issue #440 geschlossen" }]);
  });
  it("b nicht bei offenem Issue und nicht ohne Issue (das ist e)", async () => {
    const { report } = await audit({ bugs: { "0001": akte("0001", "open"), "0002": akte("0002", "open") }, issues: [issue(3, "open", "BUG-0001: x")] });
    expect(funde(report, "b")).toEqual([]);
    expect(funde(report, "e").map((f) => f.schluessel)).toEqual(["BUG-0002"]);
  });
  it("c: Akte done, Issue offen — CI-Bug-Issues zählen nicht als Akten-Issue", async () => {
    const ci = issue(7, "open", "CI-Bug: nightly / k8", { body: "<!-- ancientvoid-nightly:k8 -->\n<!-- /ancientvoid-nightly -->" });
    const { report } = await audit({ bugs: { "0001": akte("0001", "done", ISSUE(5)), "0002": akte("0002", "wont-fix", ISSUE(7)) }, issues: [issue(5, "open", "BUG-0001: x"), ci] });
    expect(funde(report, "c")).toEqual([{ klasse: "c", schluessel: "BUG-0001", detail: "Akte done, Issue #5 offen" }]);
  });
  it("c nicht bei geschlossenem Issue", async () => {
    const { report } = await audit({ bugs: { "0001": akte("0001", "done", ISSUE(5)) }, issues: [issue(5, "closed", "BUG-0001: x")] });
    expect(funde(report, "c")).toEqual([]);
  });
});

describe("Klasse d — forge: ohne Issue-Nummer oder ohne Akte", () => {
  it("open/in-progress mit PR-only-Link: forge hat keine Issue-Nummer, obwohl ein Issue über den Titel existiert", async () => {
    const { report } = await audit({ bugs: { "0302": akte("0302", "open", PULL(532)) }, issues: [issue(9, "open", "BUG-0302: Flake")] });
    expect(funde(report, "d")).toEqual([{ klasse: "d", schluessel: "BUG-0302", detail: "Akte open: forge „https://github.com/a/b/pull/532“ ohne Issue-Nummer (Issue #9 über Titel/Index gefunden)" }]);
    expect(funde(report, "e")).toEqual([]);
  });
  it("done mit leerem forge: nach dem Umzug ein Fund, vor dem Umzug Altbestand; PR-Link und GitLab-Archiv sind kein Fund", async () => {
    const { report } = await audit({ bugs: { "0001": akte("0001", "done", "", "2026-11-20"), "0002": akte("0002", "done", "", "2026-11-01"), "0003": akte("0003", "done", "!124", "2026-11-20"), "0004": akte("0004", "done", PULL(40)), "0005": akte("0005", "done", "https://gitlab.com/SiLenT_Tz/AncientVoid/-/work_items/31") } });
    expect(funde(report, "d").map((f) => `${f.schluessel}: ${f.detail}`).sort()).toEqual(["BUG-0001: Akte done, forge leer", "BUG-0003: Akte done, forge „!124“ (kein GitHub-Issue)"]);
    expect(report.altbestand).toEqual({ gitlabArchiv: 1, ohneForgeVorUmzug: 1, forgeNurIndex: 0, epicsVorP71: 0 });
  });
  it("done mit leerem forge: in der Datei, aber Issue in der Indexzeile — der Rückverweis lebt in beiden, kein Fund", async () => {
    const readme = `| ID | Titel | Status | Schwere | Bereich | Forge |\n|---|---|---|---|---|---|\n${indexZeile("0001", "done", `[#5](${ISSUE(5)})`)}\n`;
    const { report } = await audit({ bugs: { "0001": akte("0001", "done", "", "2026-11-20") }, readme, issues: [issue(5, "open", "BUG-0001: x")] });
    expect(funde(report, "d")).toEqual([]);
    // Die Indexzeile trägt das Issue: Akte done gegen offenes Issue ist Klasse c.
    expect(funde(report, "c")).toEqual([{ klasse: "c", schluessel: "BUG-0001", detail: "Akte done, Issue #5 offen" }]);
    expect(report.altbestand).toEqual({ gitlabArchiv: 0, ohneForgeVorUmzug: 0, forgeNurIndex: 1, epicsVorP71: 0 });
  });
  it("d ohne Akte: Issue verweist auf BUG-NNNN, es gibt keine Datei", async () => {
    const { report } = await audit({ bugs: { "0001": akte("0001", "done", ISSUE(3)) }, issues: [issue(3, "closed", "BUG-0001: x"), issue(558, "open", "BUG-0310: Terminal-Resize")] });
    expect(funde(report, "d")).toEqual([{ klasse: "d", schluessel: "#558", detail: "Issue open verweist auf BUG-0310, keine Akte bugs/bug-0310-*.md" }]);
  });
});

describe("Klasse e — offene Akte ohne Issue", () => {
  it("meldet offene Akten ohne jedes Issue einmal (nicht zusätzlich als d)", async () => {
    const { report } = await audit({ bugs: { "0170": akte("0170", "open", "", "2026-11-16"), "0302": akte("0302", "open", PULL(532)), "0001": akte("0001", "in-progress", "https://gitlab.com/SiLenT_Tz/AncientVoid/-/work_items/31", "2026-10-01") } });
    expect(funde(report, "e")).toEqual([
      { klasse: "e", schluessel: "BUG-0001", detail: "Akte in-progress ohne Issue — forge GitLab-Archiv (kein GitHub-Issue)" },
      { klasse: "e", schluessel: "BUG-0170", detail: "Akte open ohne Issue — forge leer" },
      { klasse: "e", schluessel: "BUG-0302", detail: "Akte open ohne Issue — forge „https://github.com/a/b/pull/532“" },
    ]);
    expect(funde(report, "d")).toEqual([]);
  });
  it("nicht bei offenem Issue über Titel oder forge:", async () => {
    const { report } = await audit({ bugs: { "0001": akte("0001", "open"), "0002": akte("0002", "open", ISSUE(525)) }, issues: [issue(4, "open", "BUG-0001: x"), issue(525, "open", "Anderer Titel")] });
    expect(funde(report, "e")).toEqual([]);
  });
});

describe("Klasse f — Epic-Statuszeile ohne Tracker-Nummer", () => {
  it("meldet Epics ab P71 ohne Tracker-Nummer, auch bei „noch nicht angelegt“; eine PR-Nummer ist kein Tracker", async () => {
    const { report } = await audit({ epics: { "P74": epic("P74", "abgeschlossen"), "P76": `**Status:** Planungsentwurf · **Tracker:** noch nicht angelegt\n`, "P61": `**Status:** Code steht, Exit offen · **Issue:** [#6](${ISSUE(6)})\n`, "P85": `**Status:** Umsetzung läuft · **Tracker:** [#441](${ISSUE(441)}); Defekt [#440](${ISSUE(440)})\n`, "P72": `**Status:** umgesetzt (PR #172, verify grün) · **Phase:** P72\n` } });
    expect(funde(report, "f")).toEqual([
      { klasse: "f", schluessel: "EPIC-P72", detail: "Statuszeile ohne Tracker-Nummer: „umgesetzt (PR #172, verify grün)“" },
      { klasse: "f", schluessel: "EPIC-P74", detail: "Statuszeile ohne Tracker-Nummer: „abgeschlossen“" },
      { klasse: "f", schluessel: "EPIC-P76", detail: "Statuszeile ohne Tracker-Nummer: „Planungsentwurf“" },
    ]);
  });
  it("Klasse f gilt erst ab P71: Epics davor unterlagen keiner Tracker-Pflicht — gezählt, kein Fund; P71 selbst zählt", async () => {
    const { report } = await audit({ epics: { "P000": epic("P000", "permanent"), "P1.5": epic("P1.5", "abgeschlossen"), "P20": epic("P20", "abgeschlossen"), "P70.5": epic("P70.5", "abgeschlossen"), "P71": epic("P71", "umgesetzt") } });
    expect(funde(report, "f").map((f) => f.schluessel)).toEqual(["EPIC-P71"]);
    expect(report.altbestand.epicsVorP71).toBe(4);
  });
});

describe("Klasse g — offene Issue ohne Stand älter als 14 Tage", () => {
  const alt = { created_at: vor(30) };
  it("meldet eine offene Issue, deren letzter Stand (Kommentar/Body-Änderung) über 14 Tage zurückliegt — Label und Referenzen sind kein Stand", async () => {
    const timelines = { 6: [{ event: "labeled", created_at: vor(30) }, { event: "cross-referenced", created_at: vor(2) }, { event: "renamed", created_at: vor(2) }], 421: [kommentar(20), kommentar(16)] };
    const { api, report } = await audit({ issues: [issue(6, "open", "EPIC-P61: English UI", { ...alt, updated_at: vor(2) }), issue(421, "open", "Ohne Bezug", alt)], timelines });
    expect(funde(report, "g")).toEqual([
      { klasse: "g", schluessel: "#6", detail: "„EPIC-P61: English UI“ — Issue-Erstellung 2026-10-31T20:00:00.000Z, Schwelle 2026-11-16T20:00:00.000Z" },
      { klasse: "g", schluessel: "#421", detail: "„Ohne Bezug“ — Kommentar 2026-11-14T20:00:00.000Z, Schwelle 2026-11-16T20:00:00.000Z" },
    ]);
    expect(api.mock.calls.filter(([, path]) => path.includes("/timeline")).length).toBe(2);
  });
  it("nicht bei Kommentar, junger Issue oder Body-Änderung — die zählt nur aus GraphQL lastEditedAt, nicht aus REST-Events", async () => {
    const timelines = { 1: [kommentar(2)], 2: [{ event: "edited", created_at: vor(3) }], 3: [], 4: [] };
    const { options, report } = await audit({ issues: [issue(1, "open", "a", alt), issue(2, "open", "b", alt), issue(3, "open", "c", { created_at: vor(10) }), issue(4, "open", "d", alt)], timelines, lastEdited: { 2: vor(25), 4: vor(3) } });
    expect(funde(report, "g")).toEqual([{ klasse: "g", schluessel: "#2", detail: "„b“ — Body-Änderung 2026-11-05T20:00:00.000Z, Schwelle 2026-11-16T20:00:00.000Z" }]);
    expect(options.graphql.mock.calls.map(([query, variables]) => [query.includes("lastEditedAt"), variables])).toEqual([[true, { owner: "a", name: "b", number: 1 }], [true, { owner: "a", name: "b", number: 2 }], [true, { owner: "a", name: "b", number: 3 }], [true, { owner: "a", name: "b", number: 4 }]]);
  });
  it("Body-Edit per GraphQL hebt den Stand — die REST-Timeline zeigt ihn nicht (#6)", async () => {
    const timelines = { 6: [{ event: "labeled", created_at: vor(30) }, { event: "cross-referenced", created_at: vor(2) }, { event: "renamed", created_at: vor(2) }] };
    const frisch = await audit({ issues: [issue(6, "open", "EPIC-P61: English UI", alt)], timelines, lastEdited: { 6: vor(2) } });
    expect(funde(frisch.report, "g")).toEqual([]);
    const altEdit = await audit({ issues: [issue(6, "open", "EPIC-P61: English UI", alt)], timelines, lastEdited: { 6: vor(20) } });
    expect(funde(altEdit.report, "g")).toEqual([{ klasse: "g", schluessel: "#6", detail: "„EPIC-P61: English UI“ — Body-Änderung 2026-11-10T20:00:00.000Z, Schwelle 2026-11-16T20:00:00.000Z" }]);
  });
  it("GraphQL-Fehler (oder fehlender Client) ist ein lauter Klasse-g-Fund — auch bei junger Issue, nie still veraltet oder aktuell", async () => {
    const versagt = graphqlFake();
    versagt.mockRejectedValue(new Error("GraphQL: Resource not accessible by integration"));
    const { report } = await audit({ issues: [issue(1, "open", "a", { created_at: vor(1) })], graphql: versagt });
    expect(funde(report, "g")).toEqual([{ klasse: "g", schluessel: "#1", detail: "„a“ — Stand nicht lesbar (GraphQL: Resource not accessible by integration)" }]);
    const ohne = await audit({ issues: [issue(1, "open", "a", { created_at: vor(1) })], graphql: null });
    expect(funde(ohne.report, "g").map((f) => f.detail)).toEqual(["„a“ — Stand nicht lesbar (GraphQL: kein Client injiziert)"]);
  });
  it("liest den Stand paginiert: ein Kommentar auf Seite 2 zählt", async () => {
    const seite1 = Array.from({ length: 100 }, () => ({ event: "referenced", created_at: vor(30) }));
    const { api, report } = await audit({ issues: [issue(1, "open", "a", { ...alt, updated_at: vor(1) })], timelines: { 1: (page) => (page === 1 ? seite1 : [kommentar(1)]) } });
    expect(funde(report, "g")).toEqual([]);
    expect(api.mock.calls.some(([, path]) => path === "issues/1/timeline?per_page=100&page=2")).toBe(true);
  });
  it("nimmt Planungsentwürfe, On-hold-Epics, CI-Bugs, das Drift-Issue, geschlossene Issues und PRs aus", async () => {
    const epics = { "P87": epic("P87", "Planungsentwurf (Nutzerauftrag)"), "P30": epic("P30", "On hold (Nutzerentscheid)"), "P61": epic("P61", "Code steht, Exit offen") };
    const issues = [
      issue(468, "open", "EPIC-P87 — Messserie", alt),
      issue(1, "open", "EPIC-P30 — Sink", alt),
      issue(450, "open", "CI-Bug: nightly / e2e", { ...alt, body: "<!-- ancientvoid-nightly:e2e -->" }),
      issue(700, "open", DRIFT_TITLE, { ...alt, body: DRIFT_MARKER }),
      issue(2, "closed", "EPIC-P61: alt", alt),
      issue(3, "open", "EPIC-P61: English UI", alt),
      { ...issue(4, "open", "EPIC-P61: PR", alt), pull_request: { url: "pr" } },
    ];
    const { report } = await audit({ epics, issues, timelines: { 3: [] } });
    expect(funde(report, "g").map((f) => f.schluessel)).toEqual(["#3"]);
  });
});

describe("Klasse h — offene Issue ohne Soll-Label", () => {
  const mitAkte = { "0007": "---\nid: BUG-0007\nslug: x\nstatus: open\nseverity: S2\narea: pwa\nforge: \"\"\ncreated: 2026-11-20\n---\n\n# BUG-0007 — x\n" };
  const label = (...namen) => namen.map((name) => ({ name }));
  it("meldet fehlende severity/area-Labels einer Bug-Issue und fehlendes type: epic", async () => {
    const { report } = await audit({ bugs: mitAkte, epics: { P72: epic("P72", "in Umsetzung", { tracker: "9" }) }, issues: [issue(5, "open", "BUG-0007 Titel", { labels: label("bug") }), issue(9, "open", "EPIC-P72: x", { labels: label("enhancement") })] });
    expect(funde(report, "h").map((f) => `${f.schluessel}: ${f.detail.split("fehlt: ")[1]}`)).toEqual(["#5: severity: S2, area: pwa", "#9: type: epic"]);
  });
  it("schweigt bei vollständigen Labels, geschlossenen Issues und Issues ohne Akte", async () => {
    const { report } = await audit({ bugs: mitAkte, issues: [issue(5, "open", "BUG-0007 Titel", { labels: label("bug", "severity: S2", "area: pwa") }), issue(6, "closed", "BUG-0007 alt", { labels: [] }), issue(8, "open", "Frage", { labels: [] })] });
    expect(funde(report, "h")).toEqual([]);
  });
});

describe("Altbestand und unlesbare Akten", () => {
  it("liest Status und Forge der Akten ohne Frontmatter aus der Indexzeile — Altbestand bei done wird nicht gemeldet", async () => {
    const readme = `| ID | Titel | Status | Schwere | Bereich | Forge |\n|---|---|---|---|---|---|\n${indexZeile("0177", "done", "—")}\n${indexZeile("0180", "done", `[#40](${PULL(40)})`)}\n${indexZeile("0195", "done", `[#126](${ISSUE(126)})`)}\n${indexZeile("0202", "open", "—")}\n`;
    const { report } = await audit({ bugs: { "0177": ohneFrontmatter("0177", "open"), "0180": ohneFrontmatter("0180", "open"), "0195": ohneFrontmatter("0195", "open"), "0202": ohneFrontmatter("0202", "done") }, readme, issues: [issue(126, "closed", "Terminal-CSS bricht den Ratchet")] });
    expect(funde(report, "c")).toEqual([]);
    expect(funde(report, "d")).toEqual([]);
    expect(funde(report, "e").map((f) => f.schluessel)).toEqual(["BUG-0202"]);
    expect(report.altbestand).toEqual({ gitlabArchiv: 0, ohneForgeVorUmzug: 1, forgeNurIndex: 0, epicsVorP71: 0 });
  });
  it("meldet eine Akte ohne lesbaren Status laut, statt sie zu überspringen", async () => {
    const readme = `| ID | Titel | Status | Schwere | Bereich | Forge |\n|---|---|---|---|---|---|\n${indexZeile("0002", "fixed", "—")}\n`;
    const { report } = await audit({ bugs: { "0001": ohneFrontmatter("0001", "done"), "0002": ohneFrontmatter("0002", "done"), "0003": akte("0003", "behoben") }, readme });
    expect(funde(report, "unlesbar")).toEqual([
      { klasse: "unlesbar", schluessel: "BUG-0001", detail: "Status nicht lesbar (ohne Frontmatter und ohne Indexzeile)" },
      { klasse: "unlesbar", schluessel: "BUG-0002", detail: "Status nicht lesbar (Indexzeile: „fixed“)" },
      { klasse: "unlesbar", schluessel: "BUG-0003", detail: "Status nicht lesbar (Frontmatter: „behoben“)" },
    ]);
    expect(funde(report, "d")).toEqual([]);
  });
  it("liest Frontmatter mit Kommentar, Anführungszeichen und leerem Wert", () => {
    expect(parseFrontmatter('---\nid: BUG-0001\nstatus: done\nforge: ""   # GitHub-Issue- oder PR-URL\ncommit: "a9780b75"\nreporter: "Nutzer #1 (x)"\nepic:\n---\n# x')).toEqual({ id: "BUG-0001", status: "done", forge: "", commit: "a9780b75", reporter: "Nutzer #1 (x)", epic: "" });
    expect(parseFrontmatter("# BUG-0001 — kein Frontmatter")).toBeNull();
  });
});

describe("Ausnahmen aus docs/issues.md", () => {
  const abschnitt = (zeilen) => `# Issues\n\n## Pflicht\n\nText\n\n## Ausnahmen des Tracker-Audits\n\nAusnahmen sind explizit und begründet.\n\n| Schlüssel | Klasse | Begründung |\n|---|---|---|\n${zeilen.join("\n")}\n\n## Nächster Abschnitt\n\n| EPIC-P99 | f | gehört nicht mehr zur Tabelle |\n`;
  it("entfernt Funde der Klassen b–g, Schlüssel für Schlüssel, und weist die Ausnahmen als angewendet aus", async () => {
    const ausnahmen = abschnitt(["| EPIC-P74 | f | Übergangszeit nach P71 |", "| BUG-0170 | e | Windows-Repo |"]);
    const { report } = await audit({ ausnahmen, bugs: { "0170": akte("0170", "open", "", "2026-11-16") }, epics: { "P74": epic("P74", "abgeschlossen") } });
    expect(report.findings).toEqual([]);
    expect(report.ausnahmen).toEqual([{ schluessel: "EPIC-P74", klasse: "f", begruendung: "Übergangszeit nach P71", angewendet: true }, { schluessel: "BUG-0170", klasse: "e", begruendung: "Windows-Repo", angewendet: true }]);
  });
  it("lässt Klasse a nie als Ausnahme zu — der Fund bleibt", async () => {
    const { report } = await audit({ epics: { "P72": epic("P72", "abgeschlossen") }, issues: [issue(6, "open", "EPIC-P72: x")], ausnahmen: abschnitt(["| EPIC-P72 | a | soll offen bleiben |"]) });
    expect(funde(report, "a").map((f) => f.detail)).toEqual(["Issue #6 offen — würde geschlossen (Schattenbetrieb)"]);
    expect(funde(report, "Ausnahme")).toEqual([{ klasse: "Ausnahme", schluessel: "EPIC-P72", detail: "Ausnahme mit Klasse a ist nie zulässig — ein abgeschlossenes Epic verliert sein Tracker-Issue automatisch" }]);
  });
  it("meldet veraltete, unlesbare und unbegründete Ausnahmen; eine fehlende Tabelle heißt null Ausnahmen", async () => {
    const { report } = await audit({ ausnahmen: abschnitt(["| #999 | g | begründet |", "| EPIC-P72 | z | falsche Klasse |", "| foo | g | falscher Schlüssel |", "| BUG-0170 | e |   |"]) });
    expect(funde(report, "Ausnahme").map((f) => `${f.schluessel}: ${f.detail}`)).toEqual([
      "#999: Ausnahme veraltet: kein aktueller Fund der Klasse g",
      "BUG-0170: Ausnahme ohne Begründung",
      "EPIC-P72: Ausnahme unlesbar (Klasse „z“)",
      "foo: Ausnahme unlesbar (Schlüssel „foo“)",
    ]);
    expect(report.ausnahmen).toEqual([{ schluessel: "#999", klasse: "g", begruendung: "begründet", angewendet: false }]);
    const leer = await audit({ ausnahmen: "# Issues\n", issues: [issue(1, "closed", "x")] });
    expect(leer.report.ausnahmen).toEqual([]);
    expect(leer.report.findings).toEqual([]);
  });
  it("parst nur die Tabelle des Audit-Abschnitts", () => {
    expect(parseExceptions(abschnitt(["| EPIC-P72 | f | begründet |"]))).toEqual([{ schluessel: "EPIC-P72", klasse: "f", begruendung: "begründet" }]);
    expect(parseExceptions("# Issues\n\n## Anderes\n\n| EPIC-P72 | f | x |\n")).toEqual([]);
    expect(parseExceptions("")).toEqual([]);
  });
});

describe("Drift-Issue „Tracker-Drift (automatisch)“", () => {
  const drift = (number, state, body = DRIFT_MARKER) => ({ number, state, title: DRIFT_TITLE, body, created_at: vor(1), updated_at: vor(1), node_id: `NODE_${number}` });
  const fund = [issue(6, "open", "EPIC-P72: x", { created_at: vor(30) })];
  const epics = { "P72": epic("P72", "abgeschlossen") };
  it("legt bei null Funden nichts an", async () => {
    const { api, report } = await audit({ issues: [issue(6, "closed", "x")], dryRun: false });
    expect(report.findings).toEqual([]);
    expect(report.actions.drift).toEqual({ nummer: null, aktion: "keine", gepinnt: null, warnung: null });
    expect(schreibzugriffe(api)).toEqual([]);
  });
  it("legt das Issue mit Marker an und pinnt es einmal über GraphQL", async () => {
    const graphql = graphqlFake();
    const { api, report } = await audit({ epics, issues: fund, graphql, dryRun: false, runUrl: "https://github.com/a/b/actions/runs/42" });
    const [, , created] = api.mock.calls.find(([method, path]) => method === "POST" && path === "issues");
    expect(created.title).toBe(DRIFT_TITLE);
    expect(created.body).toContain(DRIFT_MARKER);
    expect(created.body).toContain("https://github.com/a/b/actions/runs/42");
    expect(created.body).toContain("Schattenbetrieb");
    expect(created.body).toContain("| a | Epic abgeschlossen, Tracker-Issue offen | 1 |");
    expect(created.body).toContain("| EPIC-P72 | Issue #6 offen — würde geschlossen (Schattenbetrieb) |");
    expect(created.body).toContain("dokumentierte Ausnahmen: 0");
    expect(report.actions.drift).toEqual({ nummer: 900, aktion: "angelegt", gepinnt: true, warnung: null });
    expect(graphql.mock.calls.filter(([query]) => query.startsWith("mutation"))).toEqual([["mutation($id: ID!) { pinIssue(input: { issueId: $id }) { issue { isPinned } } }", { id: "NODE_900" }]]);
  });
  it("holt das Pinnen eines bestehenden, ungepinnten Drift-Issues nach", async () => {
    const graphql = graphqlFake({ isPinned: false });
    const { report } = await audit({ epics, issues: [...fund, drift(12, "open")], graphql, dryRun: false });
    expect(report.actions.drift).toMatchObject({ nummer: 12, aktion: "aktualisiert", gepinnt: true });
    expect(graphql.mock.calls.filter(([query]) => query.startsWith("mutation"))).toEqual([
      ["mutation($id: ID!) { pinIssue(input: { issueId: $id }) { issue { isPinned } } }", { id: "NODE_12" }],
    ]);
  });
  it("verliert den Bericht nicht, wenn Pinnen verweigert wird — Warnung statt Abbruch", async () => {
    const graphql = graphqlFake({ pinFehler: "GraphQL: Resource not accessible by integration" });
    const { api, report } = await audit({ epics, issues: fund, graphql, dryRun: false });
    expect(api.mock.calls.some(([method, path]) => method === "POST" && path === "issues")).toBe(true);
    expect(report.actions.drift).toMatchObject({ nummer: 900, aktion: "angelegt", gepinnt: false, warnung: "Drift-Issue #900 nicht gepinnt: GraphQL: Resource not accessible by integration" });
  });
  it("aktualisiert den Body nur, wenn er sich unterscheidet (Redelivery ist idempotent)", async () => {
    const erste = await audit({ epics, issues: fund, dryRun: false });
    const body = erste.api.mock.calls.find(([method, path]) => method === "POST" && path === "issues")[2].body;
    const gleiche = await audit({ epics, issues: [...fund, drift(12, "open", body)], graphql: graphqlFake(), dryRun: false });
    expect(gleiche.report.actions.drift).toEqual({ nummer: 12, aktion: "unverändert", gepinnt: true, warnung: null });
    expect(schreibzugriffe(gleiche.api)).toEqual([]);
  });
  it("schreibt den Body bei geänderten Funden und öffnet ein geschlossenes Drift-Issue wieder — nie ein zweites", async () => {
    const andre = await audit({ epics, issues: [...fund, drift(12, "open")], dryRun: false });
    expect(andre.api.mock.calls.find(([method, path]) => method === "PATCH" && path === "issues/12")[2]).toEqual({ body: expect.stringContaining(DRIFT_MARKER) });
    expect(andre.api.mock.calls.some(([method, path]) => method === "POST" && path === "issues")).toBe(false);
    expect(andre.report.actions.drift).toEqual({ nummer: 12, aktion: "aktualisiert", gepinnt: true, warnung: null });
    const wieder = await audit({ epics, issues: [...fund, drift(12, "closed"), drift(13, "closed")], dryRun: false });
    expect(wieder.api.mock.calls.find(([method, path]) => method === "PATCH" && path === "issues/12")[2]).toEqual({ state: "open", body: expect.stringContaining(DRIFT_MARKER) });
    expect(wieder.api.mock.calls.some(([, path]) => path.startsWith("issues/13"))).toBe(false);
    expect(wieder.report.actions.drift.aktion).toBe("wieder-geöffnet");
  });
  it("schließt mit Evidenz-Kommentar, wenn keine Funde mehr bleiben; eine veraltete Ausnahme hält es offen", async () => {
    const zu = await audit({ issues: [drift(12, "open")], dryRun: false, runUrl: "https://github.com/a/b/actions/runs/43" });
    expect(zu.report.actions.drift).toEqual({ nummer: 12, aktion: "geschlossen", gepinnt: null, warnung: null });
    const evidenz = zu.api.mock.calls.find(([method, path]) => method === "POST" && path === "issues/12/comments")[2].body;
    expect(evidenz).toContain("Automatisch geschlossen (EPIC-P94 T94.5)");
    expect(evidenz).toContain("0 Funde");
    expect(evidenz).toContain("https://github.com/a/b/actions/runs/43");
    expect(zu.api.mock.calls.find(([method, path]) => method === "PATCH" && path === "issues/12")[2]).toEqual({ state: "closed", state_reason: "completed" });
    const veraltet = await audit({ issues: [drift(12, "open")], ausnahmen: "## Ausnahmen des Tracker-Audits\n\n| Schlüssel | Klasse | Begründung |\n|---|---|---|\n| EPIC-P99 | f | x |\n", dryRun: false });
    expect(veraltet.report.actions.drift.aktion).toBe("aktualisiert");
  });
  it("schreibt im dry-run nichts, auch nicht das Drift-Issue", async () => {
    const { api, options, report } = await audit({ epics, issues: fund });
    expect(report.actions.drift).toEqual({ nummer: null, aktion: "würde angelegt (dry-run)", gepinnt: null, warnung: null });
    expect(schreibzugriffe(api)).toEqual([]);
    expect(options.graphql.mock.calls.every(([query]) => query.startsWith("query") && query.includes("lastEditedAt"))).toBe(true);
  });
});

describe("Sicherheit, Fehler und Workflow", () => {
  it("zeigt API-Fehler unverändert weiter, ohne Token oder Antwortbody", async () => {
    const { api, options } = await audit({ issues: [] });
    const versagt = Object.assign(new Error("GitHub GET issues?state=all&per_page=100&page=1: HTTP 403"), { status: 403 });
    api.mockRejectedValue(versagt);
    await expect(runAudit(api, { ...options, dryRun: true })).rejects.toBe(versagt);
    const request = vi.fn().mockResolvedValue({ ok: false, status: 401 });
    const fehler = await githubGraphql("private-token", request)("mutation { x }").catch((error) => error);
    expect(fehler.message).toBe("GitHub GraphQL: HTTP 401");
    expect(fehler.message).not.toContain("private-token");
    const verweigert = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ errors: [{ message: "Resource not accessible by integration" }] }) });
    await expect(githubGraphql("private-token", verweigert)("mutation { x }", { id: "N" })).rejects.toThrow("GraphQL: Resource not accessible by integration");
  });
  it("führt den Audit-Job nach close aus vertrautem main-Code, serialisiert und mit issues: write", () => {
    const bugs = load(readFileSync(new URL("../.github/workflows/nightly-bugs.yml", import.meta.url), "utf8"));
    const job = bugs.jobs.audit;
    expect(Object.keys(bugs.jobs)).toEqual(["report", "close", "audit"]);
    expect(job.needs).toBe("close");
    expect(job.if).toContain("always()");
    expect(bugs.concurrency.group).toBe("nightly-bugs");
    expect(bugs.permissions).toEqual({ contents: "read", actions: "read", issues: "write" });
    expect(job.if).toContain("github.event_name == 'workflow_dispatch'");
    expect(job.if).toContain("github.event.workflow_run.name == 'nightly'");
    for (const conclusion of ["success", "failure", "timed_out", "action_required"]) expect(job.if).toContain(conclusion);
    const checkout = job.steps.find((step) => step.uses?.startsWith("actions/checkout"));
    expect(checkout.with).toEqual({ ref: "main", "persist-credentials": false });
    expect(checkout.uses).toBe(bugs.jobs.close.steps.find((step) => step.uses?.startsWith("actions/checkout")).uses);
    expect(job.steps.find((step) => step.uses?.startsWith("actions/setup-node")).with).toEqual({ "node-version": 24 });
    const run = job.steps.find((step) => step.run);
    expect(run.run).toBe("node scripts/issue-audit.mjs");
    expect(run.env.GH_TOKEN).toBe("${{ github.token }}");
  });
});
