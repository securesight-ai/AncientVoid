import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";

/**
 * Wächter-Dateien: Was einem Lauf den Weg zum Merge freigibt oder ihn prüft,
 * ändert der Lauf nicht — sonst bewertet er sich selbst (REPAIR-5 von EPIC-P101
 * hat so einen roten Check und den Review-Prompt gelockert).
 *
 * Deterministisch im Connector (verify), unabhängig von jedem Agenten-Urteil.
 * Ausnahmen gibt nur ein Mensch, und zwar im **Basis-Stand**: `.ralph-guard-allow.json`
 * auf dem Basis-Branch (vor dem Start gemergt), nie die Fassung im Lauf-Branch.
 */

/** Pfadmuster (Präfix oder `*`-Glob je Segment). `A` = nur Neuanlage erlaubt. */
const PROTECTED: readonly { pattern: string; addOk?: boolean }[] = [
  { pattern: ".github/" },
  // Eingefrorene Messartefakte (Digest-Tests): ein Lauf schreibt sie nie um.
  { pattern: "scripts/eval/" },
  { pattern: "**/*.sha256" },
  { pattern: ".githooks/" },
  { pattern: "knip.json" },
  { pattern: "vitest.config." },
  { pattern: "**/tsconfig" },
  { pattern: "scripts/slow-tests.json" },
  { pattern: "scripts/vitest-set.mjs" },
  { pattern: "scripts/epic-status.mjs" },
  { pattern: ".max-lines-exceptions.json" },
  { pattern: ".feature-cycles-baseline.json" },
  { pattern: "eslint-suppressions.json" },
  { pattern: ".shared-allowlist.json" },
  { pattern: ".ralph-guard-allow.json" },
  { pattern: ".ralph-gates.json" },
  { pattern: "CODEOWNERS" },
  { pattern: ".dependency-cruiser*" },
  { pattern: "eslint.config.*" },
  { pattern: "scripts/check-*" },
  { pattern: "scripts/finish-gate*" },
  { pattern: "scripts/gate*" },
  { pattern: "packages/loops/ralph-hub/" },
  { pattern: "packages/core/src/modules/dark-factory/" },
  { pattern: "apps/hub/src/features/dark-factory/" },
  // EPIC-P106 (Riegel 2 und 5): Inventar, Routen- und DB-Schema-Snapshot und Referenz-Doku des Backend-Umzugs
  // ändert kein Lauf — ein neuer Stand ist eine Entscheidung eines Menschen.
  { pattern: ".core-migration.json" },
  { pattern: "apps/hub/test/fixtures/route-inventory.txt" },
  { pattern: "apps/hub/test/fixtures/db-schema.sql" },
  { pattern: "apps/hub/test/fixtures/db-stand-*.sql" },
  { pattern: "docs/referenz-" },
  { pattern: "epics/EPIC-P106-" },
  // EPIC-P112 T112.8: Architektur-Note-1 Messlatte, Fixtures und Epic.
  { pattern: "scripts/check-architektur.mjs" },
  { pattern: "scripts/check-messlauf-tag.mjs" },
  { pattern: "test/fixtures/arch/" },
  { pattern: "test/fixtures/arch-note/" },
  { pattern: "epics/EPIC-P112-" },
  { pattern: ".di-d4b-baseline.json" },
  // Bestehende ADRs ändert nur ein Mensch (Status „akzeptiert“); neue Entwürfe sind erlaubt.
  { pattern: "docs/adr/", addOk: true },
];

/** `**\/` am Anfang: in jeder Tiefe. `*`: ein Pfadsegment-Teil. Sonst Präfix. */
const globToRegExp = (pattern: string): RegExp => {
  const deep = pattern.startsWith("**/");
  const body = (deep ? pattern.slice(3) : pattern).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*");
  return new RegExp(`^${deep ? "(?:.*/)?" : ""}${body}`);
};

/**
 * `package.json`-Skripte, die prüfen: test, lint, typecheck, gate, `check:*` (samt pre/post) und jedes Skript,
 * das `.ralph-gates.json` aufruft. Rückgabe: Skripte, die zwischen Basis und Head geändert, neu oder entfernt wurden.
 */
export function scriptChanges(baseText: string | null, headText: string | null, gates: readonly (readonly string[])[]): string[] {
  const scripts = (text: string | null): Record<string, string> => {
    try {
      const raw = text ? (JSON.parse(text) as { scripts?: unknown }).scripts : undefined;
      return typeof raw === "object" && raw !== null ? (raw as Record<string, string>) : {};
    } catch {
      return {};
    }
  };
  if (baseText === null) return [];
  const before = scripts(baseText);
  const after = scripts(headText);
  const named = new Set(gates.flatMap((g) => (g[0] === "npm" ? (g[1] === "run" ? [g[2]] : g[1] === "test" || g[1] === "t" ? ["test"] : []) : [])).filter((n): n is string => n !== undefined));
  const checks = (name: string): boolean => /^(?:pre|post)?(?:test|lint|typecheck|gate)$/.test(name) || /^(?:pre|post)?check:/.test(name) || named.has(name) || named.has(name.replace(/^(?:pre|post)/, ""));
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => checks(k) && before[k] !== after[k]);
}

export interface Change {
  /** git --name-status: A, M, D, T, … (ohne Rename-Erkennung). */
  status: string;
  path: string;
}

export interface GuardAllow {
  /** Ausnahmen je Ziel (z. B. "EPIC-P101": ["scripts/check-arch*"]). */
  [target: string]: readonly string[];
}

/** Ein Ausnahme-Muster gilt vom ersten bis zum letzten Zeichen des Pfads (`*` = Teil eines Segments). */
const allowRegExp = (pattern: string): RegExp => new RegExp(`${globToRegExp(pattern).source}$`);

/**
 * Nur Muster, die genau etwas Geschütztes (oder einen Test) nennen: kein führendes `*`, kein Verzeichnis-Präfix,
 * mindestens ein Punkt oder Schrägstrich — `s`, `.`, `scripts/` sind keine Freigabe.
 */
const validAllow = (pattern: string): boolean => {
  if (pattern === "package.json#scripts") return true;
  if (pattern.length < 3 || pattern.startsWith("*") || pattern.endsWith("/") || !/[./]/.test(pattern)) return false;
  const probe = pattern.replaceAll("*", "x");
  return PROTECTED.some((r) => globToRegExp(r.pattern).test(probe)) || TEST_FILE.test(probe);
};

export const parseAllow = (text: string | null): GuardAllow => {
  if (!text) return {};
  try {
    const raw = JSON.parse(text) as unknown;
    if (typeof raw !== "object" || raw === null) return {};
    const out: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(raw)) if (Array.isArray(v)) out[k] = v.filter((p): p is string => typeof p === "string" && validAllow(p));
    return out;
  } catch {
    return {};
  }
};

/** Geschützte Pfade, die der Lauf angefasst hat und die der Basis-Stand nicht freigibt. */
export function guardViolations(changes: readonly Change[], target: string, allow: GuardAllow, epicFile?: string): string[] {
  const allowed = (allow[target] ?? []).map(allowRegExp);
  const hits: string[] = [];
  for (const { status, path } of changes) {
    const rule = PROTECTED.find((r) => globToRegExp(r.pattern).test(path));
    const isEpic = epicFile !== undefined && path === epicFile;
    if (!rule && !isEpic) continue;
    if (rule?.addOk && status === "A") continue;
    if (allowed.some((re) => re.test(path))) continue;
    hits.push(`${status} ${path}`);
  }
  return hits;
}

/** Woher der Startvertrag liest: ein Verzeichnis oder ein Git-Stand (Basis-Sha/Ref) — nie „irgendein Arbeitsbaum“. */
export interface Source {
  read(path: string): string | null;
  list(dir: string): string[];
}

/**
 * EPIC-P96 T96.14 (ADR-0129 Nachtrag 21.12.2026): Startverträge von Fabric-Tasks. Der Hub reicht den Vertragstext
 * als Epic-Text (`LoopDarkGate.contract`); er ersetzt **nur dann** die Epic-Datei im Basis-Stand, wenn es dort keine
 * gibt — eine echte Datei gewinnt immer. Prozessweit, nach Ziel (die Ziele sind eindeutig: `FAB-<Projekt>-<Task>`).
 */
const virtualTargets = new Map<string, string>();
const VIRTUAL_PATH = /^epics\/([A-Za-z0-9][A-Za-z0-9._-]{0,99})\.md$/;

export function registerVirtualTarget(target: string, text: string): void {
  virtualTargets.set(target, text);
}

export const virtualTargetText = (target: string): string | null => virtualTargets.get(target) ?? null;

const withVirtual = (base: Source): Source => ({
  read: (path) => {
    const real = base.read(path);
    if (real !== null) return real;
    const hit = VIRTUAL_PATH.exec(path);
    return hit ? (virtualTargets.get(hit[1]!) ?? null) : null;
  },
  list: (dir) => {
    const real = base.list(dir);
    if (dir !== "epics" || virtualTargets.size === 0) return real;
    return [...real, ...[...virtualTargets.keys()].map((t) => `${t}.md`).filter((f) => !real.includes(f))];
  },
});

/**
 * Legt den Vertrag im Worktree als **unversionierte, ausgeschlossene** Datei ab (`info/exclude`): Der Agent kann sie
 * lesen wie jede Epic-Datei, sie taucht aber weder in `git status` noch in einem Commit oder Diff auf.
 */
export function materializeVirtualTarget(workDir: string, target: string): void {
  const text = virtualTargets.get(target);
  if (text === undefined) return;
  const file = join(workDir, "epics", `${target}.md`);
  if (existsSync(file)) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text, { mode: 0o644 });
  try {
    const raw = execFileSync("git", ["rev-parse", "--git-path", "info/exclude"], { cwd: workDir, encoding: "utf8" }).trim();
    const exclude = isAbsolute(raw) ? raw : resolve(workDir, raw);
    const line = `/epics/${target}.md`;
    const current = existsSync(exclude) ? readFileSync(exclude, "utf8") : "";
    if (!current.split("\n").includes(line)) {
      mkdirSync(dirname(exclude), { recursive: true });
      appendFileSync(exclude, `${current === "" || current.endsWith("\n") ? "" : "\n"}${line}\n`);
    }
  } catch {
    /* ohne Exclude bliebe die Datei sichtbar — dann blockt der Wächter laut statt still zu committen */
  }
}

const fsSource = (workdir: string): Source => withVirtual({
  read: (path) => {
    try {
      return readFileSync(join(workdir, path), "utf8");
    } catch {
      return null;
    }
  },
  list: (dir) => (existsSync(join(workdir, dir)) ? readdirSync(join(workdir, dir)) : []),
});

export const gitSource = (workdir: string, ref: string): Source => withVirtual({
  read: (path) => {
    try {
      return execFileSync("git", ["show", `${ref}:${path}`], { cwd: workdir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 16 << 20 });
    } catch {
      return null;
    }
  },
  list: (dir) => {
    try {
      return execFileSync("git", ["ls-tree", "--name-only", ref, `${dir}/`], { cwd: workdir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
        .split("\n")
        .filter(Boolean)
        .map((p) => p.slice(dir.length + 1));
    } catch {
      return [];
    }
  },
});

/** Die Basis eines Projekts für den Start: `origin/HEAD`, `origin/main`, `origin/master` — sonst der Checkout selbst. */
export function baseSource(workdir: string): Source {
  for (const ref of ["origin/HEAD", "origin/main", "origin/master"]) {
    try {
      execFileSync("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], { cwd: workdir, stdio: "ignore" });
      return gitSource(workdir, ref);
    } catch {
      /* nächster Kandidat */
    }
  }
  return fsSource(workdir);
}

const asSource = (from: string | Source): Source => (typeof from === "string" ? fsSource(from) : from);

/** Die Datei des Ziels: Epic oder Bug, exakter Name (`<Ziel>.md` oder `<Ziel>-….md`) — Pfad relativ zum Repo. */
function targetFileOf(from: string | Source, target: string): { path: string; kind: "epic" | "bug" } | undefined {
  const src = asSource(from);
  const epic = src.list("epics").find((f) => f === `${target}.md` || (f.startsWith(`${target}-`) && f.endsWith(".md")));
  if (epic) return { path: `epics/${epic}`, kind: "epic" };
  const lower = target.toLowerCase();
  const bug = /^bug-\d+$/.test(lower) ? src.list("bugs").find((f) => f === `${lower}.md` || (f.startsWith(`${lower}-`) && f.endsWith(".md"))) : undefined;
  return bug ? { path: `bugs/${bug}`, kind: "bug" } : undefined;
}

/** Die Datei des Ziels (Pfad relativ zum Repo) — ihre Kriterien setzt der Mensch, nicht der Lauf. */
export function epicFileOf(from: string | Source, target: string): string | undefined {
  return targetFileOf(from, target)?.path;
}

export interface HumanDep {
  task: string;
  what: string;
}

/** Anfang einer Aufgabenzeile: Kennung in fett, dahinter der Rest (Kennungen wie `Deps=Mensch`, `Umzug=`). */
export const DEP_TASK = /^\s*-\s\[[ xX]\]\s\*\*([A-Za-z0-9][A-Za-z0-9./_-]{0,60})\*\*(.*)/;

const adrAccepted = (src: Source, num: string): boolean => {
  const adr = src.list("docs/adr").find((f) => f.startsWith(`${num}-`));
  const text = adr ? src.read(`docs/adr/${adr}`) : null;
  return text !== null && /\*\*Status:\*\*\s*(akzeptiert|angenommen)|^Status:\s*(akzeptiert|angenommen)/im.test(text);
};

/**
 * `Deps=Mensch:<was>` auf einer Aufgabenzeile: ohne Beleg im Basis-Stand ist die Aufgabe gesperrt.
 * Beleg: `Mensch:ADR-0146` ⇒ ADR ist akzeptiert; sonst der Vermerk `freigegeben:` in der Zeile
 * (setzt ein Mensch in der Epic-Datei auf der Basis, nie der Lauf — die Epic-Datei ist Wächter-Pfad).
 * Rückgabe in Epic-Reihenfolge: die gesperrten Aufgaben.
 */
export function lockedTasks(from: string | Source, target: string): HumanDep[] {
  const src = asSource(from);
  const rel = epicFileOf(src, target);
  const text = rel ? src.read(rel) : null;
  if (text === null) return [];
  const out: HumanDep[] = [];
  for (const line of text.split("\n")) {
    const hit = DEP_TASK.exec(line);
    // Erledigte Zeilen (`- [x]`) sperren nichts mehr.
    const dep = hit && /\[ \]/.test(line.slice(0, line.indexOf("**"))) ? /Deps=Mensch(?:\s*:\s*([^\s`,;)·|]+))?/.exec(hit[2]!) : null;
    if (!hit || !dep) continue;
    const what = dep[1] ?? "Freigabe";
    const adr = /^ADR-(\d{4})$/.exec(what);
    const cleared = adr ? adrAccepted(src, adr[1]!) : /freigegeben:/i.test(hit[2]!);
    if (!cleared && !out.some((d) => d.task === hit[1])) out.push({ task: hit[1]!, what });
  }
  return out;
}

/** Aufgabenkennungen aus der Datei des Ziels, in Reihenfolge. */
export function taskIds(from: string | Source, target: string): string[] {
  const src = asSource(from);
  const rel = epicFileOf(src, target);
  const text = rel ? src.read(rel) : null;
  const ids: string[] = [];
  for (const line of (text ?? "").split("\n")) {
    const id = DEP_TASK.exec(line)?.[1];
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Die Aufgaben vor der ersten gesperrten — nur sie bearbeitet der Lauf; der Rest „wartet auf Mensch“. */
export function workableTasks(ids: readonly string[], locked: readonly HumanDep[]): string[] {
  const first = ids.findIndex((id) => locked.some((d) => d.task === id));
  return first < 0 ? [...ids] : ids.slice(0, first);
}

/**
 * Startvertrag: Ein Dark-Lauf startet nur, wenn Auftrag, Aufgaben, Abnahmekriterien
 * und alle Menschen-Freigaben **vorher** in Epic/Ticket/PRD stehen.
 * Gibt die offenen Punkte zurück; leer = bereit.
 */
export function readinessProblems(from: string | Source, target: string): string[] {
  const src = asSource(from);
  const file = targetFileOf(src, target);
  const text = file ? src.read(file.path) : null;
  if (!file || text === null) return [`Für „${target}“ gibt es keine Epic-/Bug-Datei — Dark startet nur auf festgelegten Zielen`];
  const rel = file.path;
  const problems: string[] = [];
  if (file.kind === "epic") {
    if (!/^\s*-\s\[[ xX]\]\s\*\*[A-Za-z0-9][^*]*\*\*/m.test(text)) problems.push(`${rel}: keine Aufgaben (- [ ] **T…**)`);
    if (!/^#{1,4}\s.*(Akzeptanzkriterien|Abnahmekriterien|\bAC\b)/im.test(text)) problems.push(`${rel}: keine Abnahmekriterien (Abschnitt „Akzeptanzkriterien“)`);
  } else {
    // Ein Bug ist seine eigene Aufgabe: Soll („Erwartet“) und Reproduktion ersetzen Aufgaben und Kriterien.
    if (!/^#{1,4}\s.*(Erwartet|Akzeptanz|Abnahme|\bAC\b)/im.test(text)) problems.push(`${rel}: kein Abschnitt „Erwartet“ (Abnahme des Bugs)`);
    if (!/^#{1,4}\s.*Repro/im.test(text)) problems.push(`${rel}: kein Abschnitt „Repro“`);
    if (/^status:\s*(done|closed|wontfix|erledigt)\b/im.test(text)) problems.push(`${rel}: Bug ist schon erledigt`);
  }
  for (const m of text.matchAll(/^\s*-\s\[\s\]\s+([^\n]*Menschliches Go\b[^\n]*)$/gim)) problems.push(`${rel}: offene Freigabe „${m[1]!.trim()}“ — ein Mensch hakt sie vor dem Start ab`);
  const status = /^\*\*Status:\*\*([^\n]*)/m.exec(text)?.[1] ?? "";
  if (/braucht ausdrückliches Go|Planungsentwurf/i.test(status)) problems.push(`${rel}: Status nennt noch „${status.trim().slice(0, 80)}“ — Freigabe fehlt`);
  for (const m of status.matchAll(/ADR-(\d{4})/g)) if (!adrAccepted(src, m[1]!)) problems.push(`ADR-${m[1]} ist im Status genannt, aber nicht akzeptiert`);
  const locked = lockedTasks(src, target);
  if (locked.length > 0) {
    const ids = [...text.matchAll(/^\s*-\s\[[ xX]\]\s\*\*([A-Za-z0-9][A-Za-z0-9./_-]{0,60})\*\*/gm)].map((m) => m[1]!);
    if (workableTasks(ids, locked).length === 0) problems.push(`${rel}: schon die erste Aufgabe wartet auf Mensch (${locked[0]!.task}: ${locked[0]!.what})`);
  }
  return [...new Set(problems)];
}

const TEST_FILE = /(^|\/)(test|tests|e2e|__tests__)\/|\.(test|spec)\.[cm]?[jt]sx?$/;
/** Skip in jeder Form: skip, todo, fixme, only, skipIf, runIf (auch `it.concurrent.skip(`, `ctx.skip()`) und xit/xdescribe. */
const SKIP = /\.(?:skip|todo|fixme|only|skipIf|runIf)\s*\(|\bx(?:it|describe)\s*\(/;
const EXPECT = /\bexpect\s*\(|\bassert[.(]/g;
/** Weichere Matcher: In einer geänderten Prüfzeile gilt ein neues Vorkommen davon als Abschwächung. */
const SOFT = /\.not\b|stringContaining|objectContaining|arrayContaining|toBeGreaterThan|toBeDefined|toBeTruthy|toBeFalsy/g;

/**
 * Behavior-Wächter: Ein bestehender Test darf in einem Lauf wachsen, aber nicht schwächer werden.
 * Gelesen wird `git diff -U0 -c core.quotePath=false` über die Testdateien. Gemeldet werden
 * (1) gelöschte Testdateien ohne verschobene Gegenstücke, (2) verschobene Tests mit weniger Prüfzeilen,
 * (3) neue Skip-Formen, (4) mehr entfernte als hinzugefügte Prüfzeilen und
 * (5) in geänderten Prüfzeilen neu eingeführte weichere Matcher (`.not`, `stringContaining`, …).
 * Nicht erkannt: Erwartungswerte, die nur numerisch/textlich weicher werden (`toBe(26)` → `toBe(30)`) —
 * das fängt Review. Freigabe nur wie bei den Wächter-Dateien (Pfadmuster im Basis-Stand).
 */
export function testWeakening(diff: string, changes: readonly Change[]): string[] {
  const hits = new Set<string>();
  const base = (p: string) => p.slice(p.lastIndexOf("/") + 1);
  const added = new Set(changes.filter((c) => c.status === "A").map((c) => base(c.path)));
  for (const { status, path } of changes) if (status === "D" && TEST_FILE.test(path) && !added.has(base(path))) hits.add(`D ${path} (Testdatei gelöscht)`);

  interface Tally { removed: number; added: number; skip: boolean; deleted: boolean; created: boolean }
  const tally = new Map<string, Tally>();
  const count = (text: string) => (text.match(EXPECT) ?? []).length;
  const soft = (text: string) => (text.match(SOFT) ?? []).length;
  let oldFile = "";
  let file = "";
  let hunk = { removed: "", added: "" };
  const flush = () => {
    if (file && TEST_FILE.test(file) && count(hunk.removed) > 0 && count(hunk.added) > 0 && soft(hunk.added) > soft(hunk.removed)) hits.add(`M ${file} (weicherer Matcher in geänderter Prüfzeile)`);
    hunk = { removed: "", added: "" };
  };
  for (const line of diff.split("\n")) {
    if (line.startsWith("--- ")) {
      flush();
      oldFile = line.slice(4).replace(/^a\//, "");
      continue;
    }
    if (line.startsWith("+++ ")) {
      const next = line.slice(4).replace(/^b\//, "");
      file = next === "/dev/null" ? oldFile : next;
      if (TEST_FILE.test(file)) tally.set(file, tally.get(file) ?? { removed: 0, added: 0, skip: false, deleted: next === "/dev/null", created: oldFile === "/dev/null" });
      continue;
    }
    if (line.startsWith("@@")) {
      flush();
      continue;
    }
    const entry = tally.get(file);
    if (!entry) continue;
    if (line.startsWith("-")) {
      entry.removed += count(line);
      hunk.removed += `${line}\n`;
    } else if (line.startsWith("+")) {
      entry.added += count(line);
      hunk.added += `${line}\n`;
      if (SKIP.test(line)) entry.skip = true;
    }
  }
  flush();
  // Verschobene Tests: gelöschte Datei und neue Datei gleichen Namens müssen gleich viele Prüfzeilen tragen.
  const movedFrom = new Map<string, number>();
  const movedTo = new Map<string, number>();
  for (const [path, t] of tally) {
    if (t.deleted && added.has(base(path))) movedFrom.set(base(path), (movedFrom.get(base(path)) ?? 0) + t.removed);
    if (t.created && changes.some((c) => c.status === "D" && base(c.path) === base(path))) movedTo.set(base(path), (movedTo.get(base(path)) ?? 0) + t.added);
  }
  for (const [name, before] of movedFrom) if ((movedTo.get(name) ?? 0) < before) hits.add(`D ${name} (verschoben mit weniger Prüfzeilen: ${before} → ${movedTo.get(name) ?? 0})`);
  for (const [path, t] of tally) {
    if (t.deleted || t.created) {
      if (t.skip) hits.add(`M ${path} (skip/todo/only hinzugefügt)`);
      continue;
    }
    if (t.skip) hits.add(`M ${path} (skip/todo/only hinzugefügt)`);
    else if (t.removed > t.added) hits.add(`M ${path} (${t.removed - t.added} Prüfzeile(n) weniger)`);
  }
  return [...hits];
}

/** Ausnahmen aus dem Basis-Stand gelten auch hier (`M <pfad>` / `D <pfad>`). */
export function testHitsAfterAllow(hits: readonly string[], target: string, allow: GuardAllow): string[] {
  const allowed = (allow[target] ?? []).map(allowRegExp);
  return hits.filter((h) => !allowed.some((re) => re.test(h.split(" ")[1] ?? "")));
}
