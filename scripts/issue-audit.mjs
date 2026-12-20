#!/usr/bin/env node
// Tracker-Audit SSOT ↔ Tracker (EPIC-P94 T94.5, Regeln: docs/issues.md „Tracker-Audit“):
// liest bugs/, bugs/README.md, epics/ und docs/issues.md vom main-Checkout, holt die
// Issue-Liste und meldet Drift der Klassen a–g (epics/EPIC-P94-tracker-im-gleichgang.md
// §3.3). Geschlossen wird nur Klasse a — nur mit --auto-close bzw. nach dem Umschalten
// von SCHATTENBETRIEB und nur ohne offenen PR mit Epic-Bezug. Alles andere steht im
// gepinnten Issue „Tracker-Drift (automatisch)“; Akte-gegen-Issue-Drift (b–e) ist eine
// fachliche Entscheidung und wird nie automatisch geschlossen.
//
// Altbestand (Umzug GitLab → GitHub am 16.11.2026, Tracker-Pflicht seit EPIC-P71):
// forge:-Links auf gitlab.com/SiLenT_Tz/… sind das private Archiv ohne GitHub-Issue —
// bei done/wont-fix kein Drift, bei open/in-progress „kein GitHub-Issue“ (Klasse e).
// Akten ohne Frontmatter oder mit created: vor dem 16.11.2026 unterlagen keiner
// Tracker-Pflicht: ein leeres oder nicht-GitHub forge: ist bei done/wont-fix dann kein
// Klasse-d-Fund. Klasse f gilt für Epics ab P71; davor gab es keine Tracker-Pflicht.
// Der Bestand wird gezählt und im Bericht ausgewiesen, nie still übersprungen.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { githubApi } from "./ci-pipeline.mjs";
import { labelsForIssueTitle } from "./forge-label-rules.mjs";
import { scanEpicsDir } from "./epic-status.mjs";

export const DRIFT_TITLE = "Tracker-Drift (automatisch)";
export const DRIFT_MARKER = "<!-- ancientvoid-tracker-drift -->";
// Schattenbetrieb (EPIC-P94 T94.5): umgeschaltet am 02.12.2026 nach zwei Läufen ohne
// Fehlalarm in Klasse a (Läufe 46974314669 und 46976000444, Funde jeweils 0 bei den
// sieben dokumentierten Ausnahmen; Triage in PR #715). Das ist die einzige Stelle.
export const SCHATTENBETRIEB = false;

const KLASSEN = {
  a: "Epic abgeschlossen, Tracker-Issue offen",
  b: "Akte open/in-progress, Issue geschlossen",
  c: "Akte done, Issue offen",
  d: "forge: ohne Issue-Nummer oder ohne Akte",
  e: "offene Akte ohne Issue",
  f: "Epic-Statuszeile ohne Tracker-Nummer",
  g: "offene Issue ohne Stand älter als 14 Tage",
  h: "offene Issue ohne Soll-Label (severity/area/type)",
};
const REIHENFOLGE = [...Object.keys(KLASSEN), "unlesbar", "Ausnahme"];
const OFFEN = new Set(["open", "in-progress"]);
const GESCHLOSSEN = new Set(["done", "wont-fix"]);
const UMZUG = "2026-11-16";
const STALE_TAGE = 14;
const TRACKER_PFLICHT_AB = 71; // EPIC-P71 führt die Tracker-Pflicht ein (18.11.2026)
const TAG = 86_400_000;
const CI_MARKER = "<!-- ancientvoid-nightly:";
const BUG_TITEL = /^BUG-(\d{4})\b/;
const BUG_DATEI = /^bug-(\d{4})-.+\.md$/;
const EPIC_TOKEN = /\bEPIC-P(\d+(?:\.\d+)?)\b/g;
const AUSNAHME_SCHLUESSEL = /^(EPIC-P\d+(?:\.\d+)?|BUG-\d{4}|#\d+)$/;
const STATUSZEILE = /^\*\*Status:\*\*\s*(.+)$/;
const PIN_STATUS_QUERY = "query($id: ID!) { node(id: $id) { ... on Issue { isPinned } } }";
const PIN_MUTATION = "mutation($id: ID!) { pinIssue(input: { issueId: $id }) { issue { isPinned } } }";
const STAND_QUERY = "query($owner:String!,$name:String!,$number:Int!) { repository(owner:$owner,name:$name) { issue(number:$number) { lastEditedAt } } }";

export function githubGraphql(token, request = globalThis.fetch) {
  if (!token) throw new Error("GitHub token missing");
  return async (query, variables) => {
    const response = await request("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    if (!response.ok) throw new Error(`GitHub GraphQL: HTTP ${response.status}`);
    const result = await response.json();
    if (result.errors?.length) throw new Error(`GraphQL: ${result.errors.map((e) => e.message).join("; ")}`);
    return result.data;
  };
}

const skalar = (raw) => {
  const v = raw.trim();
  const zitiert = v.match(/^"((?:[^"\\]|\\.)*)"/) ?? v.match(/^'([^']*)'/);
  return zitiert ? zitiert[1] : v.replace(/\s+#.*$/, "").trim();
};

// Nur die flachen `key: wert`-Zeilen der Bug-Vorlage; der Job läuft ohne node_modules.
export function parseFrontmatter(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const end = lines[0]?.trim() === "---" ? lines.indexOf("---", 1) : -1;
  if (end < 0) return null;
  const frontmatter = {};
  for (const line of lines.slice(1, end)) {
    const m = line.match(/^([A-Za-z_][\w-]*):(?:\s+(.*))?$/);
    if (m) frontmatter[m[1]] = m[2] === undefined ? "" : skalar(m[2]);
  }
  return frontmatter;
}

// Zellen einer Markdown-Tabellenzeile; `\|` in einer Zelle ist kein Trenner.
const tabellenZellen = (line) => line.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim().replace(/\\\|/g, "|"));

// Tabelle unter „## Ausnahmen des Tracker-Audits“: | Schlüssel | Klasse | Begründung |
export function parseExceptions(markdown) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((l) => l.trim() === "## Ausnahmen des Tracker-Audits");
  const rows = [];
  for (const line of start < 0 ? [] : lines.slice(start + 1)) {
    if (/^##\s/.test(line)) break;
    if (!line.trim().startsWith("|")) continue;
    const cells = tabellenZellen(line);
    if (cells[0] === "Schlüssel" || cells.every((c) => /^:?-+:?$/.test(c))) continue;
    rows.push({ schluessel: cells[0] ?? "", klasse: cells[1] ?? "", begruendung: cells[2] ?? "" });
  }
  return rows;
}

export function epicTokens(text) {
  return new Set([...String(text).matchAll(EPIC_TOKEN)].map((m) => `P${m[1]}`));
}

function forgeArt(raw, repository) {
  const roh = raw.trim();
  if (!roh || roh === "—" || roh === "-") return { art: "leer", roh: "" };
  const github = roh.match(/github\.com\/([\w.-]+\/[\w.-]+)\/(issues|pull)\/(\d+)/);
  if (github) return github[1].toLowerCase() === repository.toLowerCase() ? { art: github[2] === "issues" ? "issue" : "pr", nummer: Number(github[3]), roh } : { art: "fremd", roh };
  return { art: /gitlab\.com\/SiLenT_Tz\//.test(roh) ? "gitlab" : "fremd", roh };
}

function liesAkten(bugsDir, bugsReadme, repository) {
  const index = new Map(readFileSync(bugsReadme, "utf8").split("\n").filter((l) => l.startsWith("|")).map(tabellenZellen).filter((cells) => cells.length >= 6).map((cells) => [cells[0].match(/\]\(([^)]+\.md)\)/)?.[1], cells]));
  return readdirSync(bugsDir).filter((n) => BUG_DATEI.test(n)).sort().map((datei) => {
    const nummer = Number(datei.match(BUG_DATEI)[1]);
    const frontmatter = parseFrontmatter(readFileSync(join(bugsDir, datei), "utf8"));
    const zeile = index.get(datei) ?? null;
    const quelle = frontmatter ? "Frontmatter" : zeile ? "Indexzeile" : null;
    const status = frontmatter ? frontmatter.status : zeile?.[2];
    // Der forge:-Rückverweis lebt in Datei und Indexzeile (docs/issues.md): steht er nur in der
    // Indexzeile, gilt er — gezählt, damit die Abweichung sichtbar bleibt.
    const nurIndex = Boolean(frontmatter && !frontmatter.forge && zeile?.[5] && zeile[5] !== "—");
    const forge = forgeArt(frontmatter ? (nurIndex ? zeile[5] : (frontmatter.forge ?? "")) : (zeile?.[5] ?? ""), repository);
    const alt = !frontmatter || (frontmatter.created !== undefined && frontmatter.created < UMZUG);
    return { frontmatter, datei, id: `BUG-${String(nummer).padStart(4, "0")}`, nummer, status, forge, alt, quelle, nurIndex, lesbar: OFFEN.has(status) || GESCHLOSSEN.has(status) };
  });
}

function liesEpics(epicsDir) {
  return scanEpicsDir(epicsDir).filter((e) => e.epic).map((e) => {
    const zeile = readFileSync(join(epicsDir, e.file), "utf8").split("\n").find((l) => STATUSZEILE.test(l))?.match(STATUSZEILE)[1] ?? null;
    const tracker = new Set([...(zeile ?? "").matchAll(/\bissues\/(\d+)\b/g)].map((m) => Number(m[1])));
    for (const m of (zeile ?? "").matchAll(/\*\*(?:Tracker|Issue):\*\*\s*\[?#(\d+)\b/g)) tracker.add(Number(m[1]));
    const segment = (e.segment ?? "").toLowerCase();
    // Abgeschlossen verlangt eine Statuszeile: classifyEpicText allein ließe eine Datei
    // ohne Statuszeile und leerer Checkliste als „nicht offen“ durch.
    return { ...e, id: `EPIC-${e.phase}`, zeile, tracker, abgeschlossen: zeile !== null && !e.open, entwurf: segment.includes("planungsentwurf") || /\bon hold\b/.test(segment), trackerPflicht: Number.parseFloat(e.phase.slice(1)) >= TRACKER_PFLICHT_AB };
  });
}

async function listAll(api, base) {
  const alles = [];
  for (let page = 1; ; page++) {
    const teil = await api("GET", `${base}&per_page=100&page=${page}`);
    alles.push(...teil);
    if (teil.length < 100) break;
  }
  return alles;
}

// Stand = letzter Kommentar (REST-Timeline, `commented`) oder letzte Body-Änderung (GraphQL
// lastEditedAt — Body-Edits stehen nicht in der REST-Timeline). updated_at reicht nicht: Label,
// Umbenennung und Zuweisung schieben es ebenfalls, Referenzen dagegen nicht.
async function letzterStand(api, graphql, issue, repository) {
  let stand = { zeit: Date.parse(issue.created_at), herkunft: "Issue-Erstellung" };
  for (let page = 1; ; page++) {
    const events = await api("GET", `issues/${issue.number}/timeline?per_page=100&page=${page}`);
    for (const event of events) {
      if (event.event !== "commented") continue;
      const zeit = Date.parse(event.created_at);
      if (zeit > stand.zeit) stand = { zeit, herkunft: "Kommentar" };
    }
    if (events.length < 100) break;
  }
  if (typeof graphql !== "function") return { fehler: "Stand nicht lesbar (GraphQL: kein Client injiziert)" };
  const [owner, name] = repository.split("/");
  let lastEditedAt;
  try {
    lastEditedAt = (await graphql(STAND_QUERY, { owner, name, number: issue.number }))?.repository?.issue?.lastEditedAt;
  } catch (error) {
    return { fehler: `Stand nicht lesbar (GraphQL: ${error.message.replace(/^(GitHub GraphQL|GraphQL): /, "")})` };
  }
  const zeit = Date.parse(lastEditedAt ?? "");
  if (lastEditedAt != null && Number.isNaN(zeit)) return { fehler: `Stand nicht lesbar (GraphQL: lastEditedAt „${lastEditedAt}“)` };
  if (zeit > stand.zeit) stand = { zeit, herkunft: "Body-Änderung" };
  return stand;
}

const nums = (issues) => issues.map((i) => `#${i.number}`).join(", ");
const forgeLabel = (akte) => (akte.forge.art === "leer" ? "forge leer" : `forge „${akte.forge.roh}“`);
const zelle = (text) => String(text).replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
const nachZahl = (a, b) => a.localeCompare(b, "de", { numeric: true });

function evidenz(epic, issue, runUrl) {
  return `Automatisch geschlossen (EPIC-P94 T94.5): Epic „${epic.id}“ (epics/${epic.file}) ist abgeschlossen (Statuszeile: „${epic.segment}“, Checkliste abgearbeitet), kein offener PR mit Bezug.\n\nRe-Open: \`gh issue reopen ${issue.number}\` (docs/issues.md).${runUrl ? `\nLauf: ${runUrl}` : ""}`;
}

function renderDriftBody({ findings, ausnahmen, zeit, runUrl, autoClose, geschlossen }) {
  const zeilen = [
    DRIFT_MARKER,
    "",
    "Automatischer Drift-Audit SSOT ↔ Tracker (EPIC-P94 T94.5, `scripts/issue-audit.mjs`; Regeln und Ausnahmen: `docs/issues.md`). Der Job verwaltet diesen Body vollständig — Kommentare bleiben frei.",
    "",
    `Stand: ${zeit.toISOString()} · ${runUrl ? `[Lauf](${runUrl})` : "kein Lauf-Link"} · ${autoClose ? "Auto-Close für Klasse a aktiv" : "Schattenbetrieb: Klasse a wird nur gemeldet, nichts geschlossen"}.`,
    "",
    `Funde: ${findings.length} · dokumentierte Ausnahmen: ${ausnahmen.length}`,
    "",
    "| Klasse | Fund | Anzahl |",
    "|---|---|---|",
    ...Object.entries(KLASSEN).map(([k, text]) => `| ${k} | ${text} | ${findings.filter((f) => f.klasse === k).length} |`),
  ];
  for (const klasse of REIHENFOLGE) {
    const funde = findings.filter((f) => f.klasse === klasse);
    if (!funde.length) continue;
    zeilen.push("", `### ${klasse}${KLASSEN[klasse] ? ` — ${KLASSEN[klasse]}` : ""} (${funde.length})`, "", "| Schlüssel | Detail |", "|---|---|", ...funde.map((f) => `| ${zelle(f.schluessel)} | ${zelle(f.detail)} |`));
  }
  if (geschlossen.length) zeilen.push("", "Automatisch geschlossen (Evidenz-Kommentar in der Issue):", ...geschlossen.map((g) => `- ${g.epic} → #${g.nummer}`));
  return `${zeilen.join("\n")}\n`;
}

/**
 * Der Audit selbst — rein, mit injiziertem api (GitHub REST), graphql (Pinnen) und
 * Pfaden; `main()` verdrahtet unten nur Umgebung und Token. Liefert die Funde
 * `{ klasse, schluessel, detail }[]` nach Abzug der dokumentierten Ausnahmen, die
 * Ausnahmen mit `angewendet`, die ergriffenen Aktionen und den gezählten Altbestand.
 * dryRun: nur GET — geplante Aktionen stehen im Ergebnis, geschrieben wird nichts.
 */
export async function runAudit(api, { bugsDir, bugsReadme, epicsDir, issuesDoc, now = new Date(), autoClose = false, dryRun = false, repository = "securesight-ai/AncientVoid", runUrl = null, graphql = null } = {}) {
  const zeit = new Date(now);
  const schwelle = zeit.getTime() - STALE_TAGE * TAG;
  const schreibe = async (method, path, body) => (dryRun ? null : api(method, path, body));
  const akten = liesAkten(bugsDir, bugsReadme, repository);
  const epics = liesEpics(epicsDir);
  const issues = (await listAll(api, "issues?state=all")).filter((i) => !i.pull_request);
  // CI-Bug-Issues haben keine Akte und ihren eigenen Lebenszyklus; das Drift-Issue ist der Bericht selbst.
  const relevant = issues.filter((i) => !i.body?.includes(CI_MARKER) && !i.body?.includes(DRIFT_MARKER));
  const byBug = new Map();
  for (const i of relevant) {
    const n = i.title.match(BUG_TITEL)?.[1];
    if (n) byBug.set(Number(n), [...(byBug.get(Number(n)) ?? []), i]);
  }
  const tracker = (phase) => relevant.filter((i) => epicTokens(i.title).has(phase));
  const findings = [];
  const actions = { geschlossen: [], drift: null };

  // a — abgeschlossenes Epic, Tracker-Issue offen. Doppel-ID (EPIC-P91 ×2, T94.2): solange
  // ein Epic derselben Phase offen ist, trackt das Issue noch Arbeit.
  const kandidaten = epics.filter((e) => e.abgeschlossen && tracker(e.phase).some((i) => i.state === "open"));
  const pulls = kandidaten.length ? await listAll(api, "pulls?state=open") : [];
  for (const epic of kandidaten) {
    if (epics.some((e) => e.phase === epic.phase && !e.abgeschlossen)) continue;
    const offen = tracker(epic.phase).filter((i) => i.state === "open");
    const prs = pulls.filter((pr) => epicTokens(pr.title).has(epic.phase));
    if (autoClose && !prs.length) {
      for (const issue of offen) {
        await schreibe("POST", `issues/${issue.number}/comments`, { body: evidenz(epic, issue, runUrl) });
        await schreibe("PATCH", `issues/${issue.number}`, { state: "closed", state_reason: "completed" });
        actions.geschlossen.push({ nummer: issue.number, epic: epic.id });
      }
      continue;
    }
    findings.push({ klasse: "a", schluessel: epic.id, detail: `Issue ${nums(offen)} offen — ${prs.length ? `offener PR ${prs.map((p) => `#${p.number}`).join(", ")} mit Epic-Bezug, bleibt offen` : autoClose ? "würde geschlossen (dry-run)" : "würde geschlossen (Schattenbetrieb)"}` });
  }

  // b–e — Akte gegen Issue: Issue gehört zur Akte über BUG-NNNN im Titel oder forge:.
  for (const akte of akten) {
    if (!akte.lesbar) {
      findings.push({ klasse: "unlesbar", schluessel: akte.id, detail: `Status nicht lesbar (${akte.quelle ? `${akte.quelle}: ${akte.status ? `„${akte.status}“` : "kein status"}` : "ohne Frontmatter und ohne Indexzeile"})` });
      continue;
    }
    const forgeIssue = akte.forge.art === "issue" ? relevant.filter((i) => i.number === akte.forge.nummer) : [];
    const zugehoerig = [...new Set([...(byBug.get(akte.nummer) ?? []), ...forgeIssue])];
    const offene = zugehoerig.filter((i) => i.state === "open");
    if (OFFEN.has(akte.status)) {
      if (zugehoerig.length && !offene.length) findings.push({ klasse: "b", schluessel: akte.id, detail: `Akte ${akte.status}, Issue ${nums(zugehoerig)} geschlossen` });
      // e vor d: eine offene Akte ohne jedes Issue ist ein Fund; d meldet die Akte erst, wenn
      // das Issue (über Titel/Index) existiert und nur der forge:-Rückverweis die Nummer vermisst.
      if (!zugehoerig.length) findings.push({ klasse: "e", schluessel: akte.id, detail: `Akte ${akte.status} ohne Issue — ${akte.forge.art === "gitlab" ? "forge GitLab-Archiv (kein GitHub-Issue)" : forgeLabel(akte)}` });
      else if (akte.forge.art !== "issue") findings.push({ klasse: "d", schluessel: akte.id, detail: `Akte ${akte.status}: ${forgeLabel(akte)} ohne Issue-Nummer (Issue ${nums(zugehoerig)} über Titel/Index gefunden)` });
    } else if (GESCHLOSSEN.has(akte.status)) {
      if (offene.length) findings.push({ klasse: "c", schluessel: akte.id, detail: `Akte ${akte.status}, Issue ${nums(offene)} offen` });
      if (!akte.alt && akte.forge.art !== "issue" && akte.forge.art !== "pr" && akte.forge.art !== "gitlab") findings.push({ klasse: "d", schluessel: akte.id, detail: `Akte ${akte.status}, ${akte.forge.art === "leer" ? "forge leer" : `${forgeLabel(akte)} (kein GitHub-Issue)`}` });
    }
  }
  for (const [n, liste] of byBug) {
    if (!akten.some((a) => a.nummer === n)) for (const issue of liste) findings.push({ klasse: "d", schluessel: `#${issue.number}`, detail: `Issue ${issue.state} verweist auf BUG-${String(n).padStart(4, "0")}, keine Akte bugs/bug-${String(n).padStart(4, "0")}-*.md` });
  }

  for (const epic of epics) if (epic.trackerPflicht && epic.tracker.size === 0) findings.push({ klasse: "f", schluessel: epic.id, detail: epic.zeile === null ? "keine Statuszeile" : `Statuszeile ohne Tracker-Nummer: „${epic.segment}“` });

  // g — offene Issue ohne Stand älter als 14 Tage; Planungsentwürfe und On-hold-Epics sind bewusst ruhig.
  for (const issue of relevant) {
    if (issue.state !== "open") continue;
    const bezug = epics.filter((e) => epicTokens(issue.title).has(e.phase));
    if (bezug.length && bezug.every((e) => e.entwurf)) continue;
    const stand = await letzterStand(api, graphql, issue, repository);
    if (stand.fehler) findings.push({ klasse: "g", schluessel: `#${issue.number}`, detail: `„${issue.title}“ — ${stand.fehler}` });
    else if (stand.zeit < schwelle) findings.push({ klasse: "g", schluessel: `#${issue.number}`, detail: `„${issue.title}“ — ${stand.herkunft} ${new Date(stand.zeit).toISOString()}, Schwelle ${new Date(schwelle).toISOString()}` });
  }

  // h — Label-Drift (docs/issues.md §Labels): Soll aus Akte (BUG) bzw. Titel (EPIC); Behebung: node scripts/forge-labels.mjs bugs --apply.
  const aktenFm = new Map(akten.filter((a) => a.frontmatter).map((a) => [a.nummer, a.frontmatter]));
  for (const issue of relevant) {
    if (issue.state !== "open") continue;
    const have = new Set((issue.labels ?? []).map((l) => String(l.name ?? l).toLowerCase()));
    const missing = labelsForIssueTitle(issue.title, aktenFm).filter((l) => !have.has(l.toLowerCase()));
    if (missing.length) findings.push({ klasse: "h", schluessel: `#${issue.number}`, detail: `„${issue.title}“ — fehlt: ${missing.join(", ")}` });
  }

  // Dokumentierte Ausnahmen: nehmen den Fund aus der Zählung; was nicht greift, ist selbst ein Fund (Ratsche nur nach unten).
  const ausnahmen = [];
  for (const row of parseExceptions(existsSync(issuesDoc) ? readFileSync(issuesDoc, "utf8") : "")) {
    const unlesbar = !AUSNAHME_SCHLUESSEL.test(row.schluessel) ? `Ausnahme unlesbar (Schlüssel „${row.schluessel}“)` : !/^[a-h]$/.test(row.klasse) ? `Ausnahme unlesbar (Klasse „${row.klasse}“)` : !row.begruendung ? "Ausnahme ohne Begründung" : null;
    if (row.klasse === "a") findings.push({ klasse: "Ausnahme", schluessel: row.schluessel, detail: "Ausnahme mit Klasse a ist nie zulässig — ein abgeschlossenes Epic verliert sein Tracker-Issue automatisch" });
    else if (unlesbar) findings.push({ klasse: "Ausnahme", schluessel: row.schluessel || "?", detail: unlesbar });
    else {
      const index = findings.findIndex((f) => f.klasse === row.klasse && f.schluessel === row.schluessel);
      if (index < 0) findings.push({ klasse: "Ausnahme", schluessel: row.schluessel, detail: `Ausnahme veraltet: kein aktueller Fund der Klasse ${row.klasse}` });
      else findings.splice(index, 1);
      ausnahmen.push({ ...row, angewendet: index >= 0 });
    }
  }
  findings.sort((x, y) => REIHENFOLGE.indexOf(x.klasse) - REIHENFOLGE.indexOf(y.klasse) || nachZahl(x.schluessel, y.schluessel));

  // Drift-Issue: genau eines (Marker), Body vollständig verwaltet; null Funde schließt es.
  const body = renderDriftBody({ findings, ausnahmen, zeit, runUrl, autoClose, geschlossen: actions.geschlossen });
  const vorhandene = issues.filter((i) => i.body?.includes(DRIFT_MARKER)).sort((a, b) => a.number - b.number);
  const drift = vorhandene[0];
  const warnungen = vorhandene.length > 1 ? [`${vorhandene.length - 1} weitere Drift-Issues (${vorhandene.slice(1).map((i) => `#${i.number}`).join(", ")}) — verwaltet wird #${drift.number}`] : [];
  let aktion = "keine";
  let gepinnt = null;
  let nummer = drift?.number ?? null;
  let nodeId = drift?.node_id;
  if (findings.length === 0) {
    if (drift?.state === "open") {
      aktion = "geschlossen";
      if (!dryRun) {
        await api("POST", `issues/${drift.number}/comments`, { body: `Automatisch geschlossen (EPIC-P94 T94.5): Der Tracker-Audit meldet keine Drift mehr (0 Funde, ${ausnahmen.length} dokumentierte Ausnahmen).${runUrl ? `\nLauf: ${runUrl}` : ""}` });
        await api("PATCH", `issues/${drift.number}`, { state: "closed", state_reason: "completed" });
      }
    }
  } else if (!drift) {
    aktion = "angelegt";
    if (!dryRun) {
      const created = await api("POST", "issues", { title: DRIFT_TITLE, body });
      nummer = created.number;
      nodeId = created.node_id;
    }
  } else if (drift.state === "closed") {
    aktion = "wieder-geöffnet";
    await schreibe("PATCH", `issues/${drift.number}`, { state: "open", body });
  } else if (drift.body !== body) {
    aktion = "aktualisiert";
    await schreibe("PATCH", `issues/${drift.number}`, { body });
  } else aktion = "unverändert";
  if (!dryRun && findings.length && nodeId && graphql) {
    try {
      const current = drift ? (await graphql(PIN_STATUS_QUERY, { id: nodeId })).node : null;
      if (!current?.isPinned) await graphql(PIN_MUTATION, { id: nodeId });
      gepinnt = true;
    } catch (error) {
      gepinnt = false;
      warnungen.push(`Drift-Issue #${nummer} nicht gepinnt: ${error.message}`);
    }
  }
  actions.drift = { nummer, aktion: dryRun && aktion !== "keine" && aktion !== "unverändert" ? `würde ${aktion} (dry-run)` : aktion, gepinnt, warnung: warnungen.join("; ") || null };

  const zaehler = Object.fromEntries(REIHENFOLGE.map((k) => [k, findings.filter((f) => f.klasse === k).length]));
  const altbestand = {
    gitlabArchiv: akten.filter((a) => a.lesbar && GESCHLOSSEN.has(a.status) && a.forge.art === "gitlab").length,
    ohneForgeVorUmzug: akten.filter((a) => a.lesbar && GESCHLOSSEN.has(a.status) && a.alt && a.forge.art !== "issue" && a.forge.art !== "pr" && a.forge.art !== "gitlab").length,
    forgeNurIndex: akten.filter((a) => a.nurIndex).length,
    epicsVorP71: epics.filter((e) => !e.trackerPflicht).length,
  };
  return { zeit, schwelle: new Date(schwelle), findings, ausnahmen, zaehler, altbestand, actions, autoClose, dryRun };
}

export function renderReport(report) {
  const { findings, zaehler, ausnahmen, altbestand, actions, zeit, autoClose, dryRun } = report;
  const zeilen = [
    `Tracker-Audit (EPIC-P94 T94.5) — Stand ${zeit.toISOString()} · ${autoClose ? "Auto-Close für Klasse a aktiv" : "Schattenbetrieb (Klasse a wird nur gemeldet)"}${dryRun ? " · dry-run (keine Schreibzugriffe)" : ""}`,
    `Funde: ${findings.length} · dokumentierte Ausnahmen: ${ausnahmen.length}`,
  ];
  for (const klasse of REIHENFOLGE) {
    const funde = findings.filter((f) => f.klasse === klasse);
    zeilen.push(`  ${klasse}  ${zaehler[klasse]}  ${KLASSEN[klasse] ?? (klasse === "unlesbar" ? "Akte ohne lesbaren Status" : "Ausnahmen veraltet, unlesbar oder unzulässig")}`);
    zeilen.push(...funde.map((f) => `     ${f.schluessel}  ${f.detail}`));
  }
  zeilen.push(`Altbestand (Regel, nicht gemeldet): ${altbestand.gitlabArchiv} GitLab-Archiv-Links bei done/wont-fix · ${altbestand.ohneForgeVorUmzug} Akten ohne forge: vor dem ${UMZUG} oder ohne Frontmatter (done/wont-fix) · ${altbestand.forgeNurIndex} Akten mit forge: nur in der Indexzeile · ${altbestand.epicsVorP71} Epics vor P${TRACKER_PFLICHT_AB} ohne Tracker-Pflicht`);
  zeilen.push(`Drift-Issue: ${actions.drift.nummer === null ? "—" : `#${actions.drift.nummer}`} — ${actions.drift.aktion}${actions.drift.gepinnt === false ? " (nicht gepinnt)" : ""}`);
  zeilen.push(`Automatisch geschlossen: ${actions.geschlossen.length ? actions.geschlossen.map((g) => `#${g.nummer} (${g.epic})`).join(", ") : "—"}`);
  return zeilen.join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some((a) => !["--dry-run", "--auto-close"].includes(a))) throw new Error("Usage: node scripts/issue-audit.mjs [--dry-run] [--auto-close]");
  const dryRun = args.includes("--dry-run");
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const repository = process.env.GITHUB_REPOSITORY;
  const runUrl = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${repository}/actions/runs/${process.env.GITHUB_RUN_ID}` : null;
  const report = await runAudit(githubApi(process.env.GH_TOKEN, repository), {
    bugsDir: join(root, "bugs"),
    bugsReadme: join(root, "bugs/README.md"),
    epicsDir: join(root, "epics"),
    issuesDoc: join(root, "docs/issues.md"),
    repository,
    runUrl,
    graphql: githubGraphql(process.env.GH_TOKEN),
    dryRun,
    autoClose: !dryRun && (args.includes("--auto-close") || !SCHATTENBETRIEB),
  });
  console.log(renderReport(report));
  if (report.actions.drift.warnung) console.log(`::warning::${report.actions.drift.warnung}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  });
}
