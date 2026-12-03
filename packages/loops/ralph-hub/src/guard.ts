import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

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
export const PROTECTED: readonly { pattern: string; addOk?: boolean }[] = [
  { pattern: ".github/" },
  { pattern: ".husky/" },
  { pattern: ".shared-allowlist.json" },
  { pattern: ".ralph-guard-allow.json" },
  { pattern: "CODEOWNERS" },
  { pattern: ".dependency-cruiser*" },
  { pattern: "eslint.config.*" },
  { pattern: "scripts/check-*" },
  { pattern: "scripts/finish-gate*" },
  { pattern: "scripts/gate*" },
  { pattern: "packages/loops/ralph-hub/" },
  { pattern: "packages/core/src/modules/dark-factory/" },
  { pattern: "apps/hub/src/features/dark-factory/" },
  // Bestehende ADRs ändert nur ein Mensch (Status „akzeptiert“); neue Entwürfe sind erlaubt.
  { pattern: "docs/adr/", addOk: true },
];

const globToRegExp = (pattern: string): RegExp =>
  new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*")}`);

export interface Change {
  /** git --name-status: A, M, D, T, … (ohne Rename-Erkennung). */
  status: string;
  path: string;
}

export interface GuardAllow {
  /** Ausnahmen je Ziel (z. B. "EPIC-P101": ["scripts/check-arch*"]). */
  [target: string]: readonly string[];
}

export const parseAllow = (text: string | null): GuardAllow => {
  if (!text) return {};
  try {
    const raw = JSON.parse(text) as unknown;
    if (typeof raw !== "object" || raw === null) return {};
    const out: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(raw)) if (Array.isArray(v)) out[k] = v.filter((p): p is string => typeof p === "string" && p.length > 0 && !p.startsWith("*"));
    return out;
  } catch {
    return {};
  }
};

/** Geschützte Pfade, die der Lauf angefasst hat und die der Basis-Stand nicht freigibt. */
export function guardViolations(changes: readonly Change[], target: string, allow: GuardAllow, epicFile?: string): string[] {
  const allowed = (allow[target] ?? []).map(globToRegExp);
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

/** Die Epic-Datei des Ziels (Pfad relativ zum Repo) — ihre Kriterien setzt der Mensch, nicht der Lauf. */
export function epicFileOf(workdir: string, target: string): string | undefined {
  const dir = join(workdir, "epics");
  if (!existsSync(dir)) return undefined;
  const file = readdirSync(dir).find((f) => f === `${target}.md` || (f.startsWith(`${target}-`) && f.endsWith(".md")));
  return file ? `epics/${file}` : undefined;
}

/**
 * Startvertrag: Ein Dark-Lauf startet nur, wenn Auftrag, Aufgaben, Abnahmekriterien
 * und alle Menschen-Freigaben **vorher** in Epic/Ticket/PRD stehen.
 * Gibt die offenen Punkte zurück; leer = bereit.
 */
export function readinessProblems(workdir: string, target: string): string[] {
  const rel = epicFileOf(workdir, target);
  if (!rel) {
    const bug = existsSync(join(workdir, "bugs")) && readdirSync(join(workdir, "bugs")).some((f) => f.startsWith(target.toLowerCase()));
    return bug ? [] : [`Für „${target}“ gibt es keine Epic-/Bug-Datei — Dark startet nur auf festgelegten Zielen`];
  }
  const text = readFileSync(join(workdir, rel), "utf8");
  const problems: string[] = [];
  if (!/^\s*-\s\[[ xX]\]\s\*\*[A-Za-z0-9][^*]*\*\*/m.test(text)) problems.push(`${rel}: keine Aufgaben (- [ ] **T…**)`);
  if (!/^#{1,4}\s.*(Akzeptanzkriterien|Abnahmekriterien|\bAC\b)/im.test(text)) problems.push(`${rel}: keine Abnahmekriterien (Abschnitt „Akzeptanzkriterien“)`);
  for (const m of text.matchAll(/^\s*-\s\[\s\]\s+([^\n]*Menschliches Go\b[^\n]*)$/gim)) problems.push(`${rel}: offene Freigabe „${m[1]!.trim()}“ — ein Mensch hakt sie vor dem Start ab`);
  const status = /^\*\*Status:\*\*([^\n]*)/m.exec(text)?.[1] ?? "";
  if (/braucht ausdrückliches Go|Planungsentwurf/i.test(status)) problems.push(`${rel}: Status nennt noch „${status.trim().slice(0, 80)}“ — Freigabe fehlt`);
  for (const m of status.matchAll(/ADR-(\d{4})/g)) {
    const dir = join(workdir, "docs", "adr");
    const adr = existsSync(dir) ? readdirSync(dir).find((f) => f.startsWith(`${m[1]}-`)) : undefined;
    const accepted = adr ? /\*\*Status:\*\*\s*(akzeptiert|angenommen)|^Status:\s*(akzeptiert|angenommen)/im.test(readFileSync(join(dir, adr), "utf8")) : false;
    if (!accepted) problems.push(`ADR-${m[1]} ist im Status genannt, aber nicht akzeptiert`);
  }
  return [...new Set(problems)];
}
