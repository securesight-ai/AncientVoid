import type { Dirent } from "node:fs";
import type { ZodError } from "zod";
import { lstat, readdir, readFile, realpath, rename, stat, writeFile } from "node:fs/promises";
import { basename, extname, join, resolve, sep } from "node:path";
import { DesignPlan, MOCKUPS_ROOT, MockupId, MockupSetSummary, planProblems, unknownPlanFields } from "@ancientvoid/contracts";

/**
 * EPIC-P99 (ADR-0143): Entwurfs-Sätze lesen. Git/Dateien sind die Quelle der Wahrheit (K7) —
 * hier liegt kein Zustand, nur Lesen, Prüfen und das Festhalten einer Entscheidung.
 */
export const PLAN_FILE = "design-plan.json";
export const KIT_DIR = "_kit";
const SINGLE_EXT = new Set([".html", ".htm", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"]);
const MAX_PLAN_BYTES = 512 * 1024;
const MAX_WALK_FILES = 400;

export class MockupError extends Error {
  readonly code: "not_found" | "invalid" | "conflict";
  constructor(code: "not_found" | "invalid" | "conflict", message: string) {
    super(message);
    this.code = code;
  }
}

export const mockupsDir = (root: string): string => join(resolve(root), MOCKUPS_ROOT);

async function isDir(p: string): Promise<boolean> {
  try {
    return (await lstat(p)).isDirectory();
  } catch {
    return false;
  }
}

/** Jüngste Änderungszeit unter einem Satz-Ordner (flach begrenzt, Symlinks nie gefolgt). */
async function newestMtime(dir: string): Promise<Date> {
  let newest = new Date(0);
  let seen = 0;
  const stack = [dir];
  while (stack.length > 0 && seen < MAX_WALK_FILES) {
    const d = stack.pop()!;
    let entries: Dirent[];
    try {
      entries = await readdir(d, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (++seen > MAX_WALK_FILES) break;
      const p = join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.isFile()) {
        const m = (await stat(p)).mtime;
        if (m > newest) newest = m;
      }
    }
  }
  return newest.getTime() === 0 ? (await stat(dir)).mtime : newest;
}

async function readJson(file: string): Promise<{ ok: true; value: unknown } | { ok: false; error: string }> {
  try {
    const st = await stat(file);
    if (st.size > MAX_PLAN_BYTES) return { ok: false, error: `${basename(file)} ist größer als ${MAX_PLAN_BYTES} Bytes` };
    return { ok: true, value: JSON.parse(await readFile(file, "utf8")) };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return { ok: false, error: `${basename(file)} fehlt` };
    return { ok: false, error: `${basename(file)} nicht lesbar: ${(err as Error).message.slice(0, 200)}` };
  }
}

function issueTexts(error: ZodError): string[] {
  return error.issues.slice(0, 15).map((i) => `${i.path.join(".") || "(Wurzel)"}: ${i.message}`.slice(0, 480));
}

export interface MockupDetail {
  summary: MockupSetSummary;
  /** Nur bei gültigem Plan. */
  plan: DesignPlan | null;
  /** Rohtext der Prüfung, falls vorhanden (verify/report.json). */
  report: unknown;
}

async function floorFindings(dir: string): Promise<{ floor: number | null; report: unknown }> {
  const r = await readJson(join(dir, "verify", "report.json"));
  if (!r.ok) return { floor: null, report: null };
  const v = r.value as { floorFindings?: unknown };
  return { floor: typeof v?.floorFindings === "number" && v.floorFindings >= 0 ? Math.floor(v.floorFindings) : null, report: r.value };
}

async function describeSet(root: string, id: string): Promise<MockupDetail> {
  const dir = join(mockupsDir(root), id);
  const updatedAt = (await newestMtime(dir)).toISOString();
  const base = { id, title: id, created: null as string | null, screens: 0, fidelities: [] as ("lo" | "hi")[], variants: 0, decided: false, floorFindings: null as number | null, unknownFields: [] as string[], updatedAt };
  const { floor, report } = await floorFindings(dir);
  const raw = await readJson(join(dir, PLAN_FILE));
  if (!raw.ok) return { summary: MockupSetSummary.parse({ ...base, status: "invalid", problems: [raw.error], floorFindings: floor }), plan: null, report };
  const parsed = DesignPlan.safeParse(raw.value);
  if (!parsed.success) {
    return { summary: MockupSetSummary.parse({ ...base, status: "invalid", problems: issueTexts(parsed.error), unknownFields: unknownPlanFields(raw.value).slice(0, 50), floorFindings: floor }), plan: null, report };
  }
  const plan = parsed.data;
  const problems = planProblems(plan).slice(0, 20);
  const files = plan.screens.flatMap((s) => s.files);
  const summary = MockupSetSummary.parse({
    ...base,
    status: problems.length > 0 ? "invalid" : "ok",
    title: plan.title,
    created: plan.created,
    screens: plan.screens.length,
    fidelities: [...new Set(files.map((f) => f.fidelity))].sort(),
    variants: new Set(files.map((f) => f.variant)).size,
    decided: plan.decision !== undefined,
    floorFindings: floor,
    problems,
    unknownFields: unknownPlanFields(raw.value).slice(0, 50),
  });
  return { summary, plan, report };
}

/** Alle Sätze (Ordner) und Einzeldateien (Bestand) unter `docs/mockups/`, neueste zuerst. */
export async function listMockups(root: string): Promise<MockupSetSummary[]> {
  const dir = mockupsDir(root);
  let entries: Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: MockupSetSummary[] = [];
  for (const e of entries) {
    if (e.name.startsWith("_") || e.name.startsWith(".")) continue;
    if (e.isDirectory()) {
      if (!MockupId.safeParse(e.name).success) {
        out.push(MockupSetSummary.parse({ id: e.name.slice(0, 200), status: "invalid", title: e.name.slice(0, 200), created: null, screens: 0, fidelities: [], variants: 0, decided: false, floorFindings: null, problems: ["Ordnername ist keine gültige Kennung (a–z, 0–9, . _ -)"], unknownFields: [], updatedAt: (await stat(join(dir, e.name))).mtime.toISOString() }));
        continue;
      }
      out.push((await describeSet(root, e.name)).summary);
    } else if (e.isFile() && SINGLE_EXT.has(extname(e.name).toLowerCase())) {
      out.push(MockupSetSummary.parse({ id: e.name.slice(0, 200), status: "single", title: e.name.slice(0, 200), created: null, screens: 1, fidelities: [], variants: 0, decided: false, floorFindings: null, problems: [], unknownFields: [], updatedAt: (await stat(join(dir, e.name))).mtime.toISOString() }));
    }
  }
  return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : a.id.localeCompare(b.id)));
}

export async function readMockup(root: string, id: string): Promise<MockupDetail> {
  if (!MockupId.safeParse(id).success || !(await isDir(join(mockupsDir(root), id)))) throw new MockupError("not_found", "Entwurf nicht gefunden");
  return describeSet(root, id);
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
};
export const MOCKUP_FILE_MAX_BYTES = 2 * 1024 * 1024;

export interface ResolvedMockupFile {
  abs: string;
  type: string;
  bytes: number;
}

/**
 * Datei unter `docs/mockups/` auflösen. `rel` ist relativ zu `docs/mockups/`
 * (`<id>/screens/a.html` oder `_kit/wire.css`). Pfad-Flucht, Symlinks nach draußen,
 * nicht freigegebene Endungen und Übergröße → `MockupError`.
 */
export async function resolveMockupFile(root: string, rel: string): Promise<ResolvedMockupFile> {
  if (!rel || rel.includes("\0") || rel.includes("\\") || rel.startsWith("/") || rel.split("/").includes("..")) throw new MockupError("not_found", "Datei nicht gefunden");
  const type = TYPES[extname(rel).toLowerCase()];
  if (!type) throw new MockupError("not_found", "Datei nicht gefunden");
  let realBase: string;
  let abs: string;
  try {
    realBase = await realpath(mockupsDir(root));
    abs = await realpath(join(realBase, rel));
  } catch {
    throw new MockupError("not_found", "Datei nicht gefunden");
  }
  if (!abs.startsWith(realBase + sep)) throw new MockupError("not_found", "Datei nicht gefunden");
  const st = await stat(abs).catch(() => null);
  if (!st?.isFile()) throw new MockupError("not_found", "Datei nicht gefunden");
  if (st.size > MOCKUP_FILE_MAX_BYTES) throw new MockupError("invalid", `Datei ist größer als ${MOCKUP_FILE_MAX_BYTES} Bytes`);
  return { abs, type, bytes: st.size };
}

/** Entscheidung festhalten (nur Menschen — die Policy der Route sorgt dafür). Unbekannte Felder bleiben. */
export async function decideMockup(root: string, id: string, input: { variants: Record<string, string>; reason?: string }, now: Date = new Date()): Promise<DesignPlan> {
  const detail = await readMockup(root, id);
  if (!detail.plan) throw new MockupError("invalid", "Plan ist ungültig — erst reparieren");
  const plan = detail.plan;
  for (const [screenId, variant] of Object.entries(input.variants)) {
    const screen = plan.screens.find((s) => s.id === screenId);
    if (!screen) throw new MockupError("invalid", `Unbekannter Screen „${screenId}“`);
    if (!screen.files.some((f) => f.variant === variant)) throw new MockupError("invalid", `Screen „${screenId}“ hat keine Variante „${variant}“`);
  }
  const file = join(mockupsDir(root), id, PLAN_FILE);
  const raw = (await readJson(file)) as { ok: true; value: Record<string, unknown> };
  const decision = { variants: { ...(plan.decision?.variants ?? {}), ...input.variants }, decidedAt: now.toISOString(), ...(input.reason ? { reason: input.reason.slice(0, 1000) } : {}) };
  const next = { ...raw.value, decision };
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  await rename(tmp, file);
  return DesignPlan.parse(next);
}

/** Dateien, die der Plan nennt, aber nicht (als normale Datei innerhalb des Satzes) existieren. */
export async function missingScreenFiles(root: string, id: string, plan: DesignPlan): Promise<string[]> {
  const out: string[] = [];
  for (const file of plan.screens.flatMap((sc) => sc.files)) {
    try {
      await resolveMockupFile(root, `${id}/${file.path}`);
    } catch {
      out.push(file.path);
    }
  }
  return [...new Set(out)];
}
