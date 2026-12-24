/**
 * EPIC-P112 T112.29: Baum/Git/Epic-Status — aus explorer.ts gesplittet (≤400 Z.).
 */
import { execFile, spawn } from "node:child_process";
import { open, readdir, realpath, lstat, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { promisify } from "node:util";
import {
  TREE_PAGE_DEFAULT,
  TREE_PAGE_MAX,
  type TreeEntry,
  type TreeListing,
  type WorkspaceIdentity,
} from "@ancientvoid/contracts";
import { containedPath } from "./explorer-path.ts";

const run = promisify(execFile);
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Natürliche, deterministische Reihenfolge: Ordner zuerst, dann numerisch-bewusst, Rohname als Tiebreak. */
export function compareEntries(a: { name: string; kind: string }, b: { name: string; kind: string }): number {
  const dirA = a.kind === "dir" ? 0 : 1;
  const dirB = b.kind === "dir" ? 0 : 1;
  if (dirA !== dirB) return dirA - dirB;
  return collator.compare(a.name, b.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

async function gitOut(cwd: string, args: string[]): Promise<string | null> {
  try {
    return (await run("git", args, { cwd, timeout: 15_000, maxBuffer: 16 * 1024 * 1024 })).stdout;
  } catch {
    return null;
  }
}

/** Welche der Pfade (relativ zur Root) git ignoriert — ein Aufruf pro Seite. */
async function ignoredSet(root: string, paths: string[]): Promise<Set<string>> {
  if (paths.length === 0) return new Set();
  return new Promise((done) => {
    const child = spawn("git", ["check-ignore", "-z", "--stdin"], { cwd: root, stdio: ["pipe", "pipe", "ignore"] });
    let out = "";
    child.stdout.on("data", (d: Buffer) => (out += d.toString("utf8")));
    child.on("error", () => done(new Set()));
    child.on("close", () => done(new Set(out.split("\0").filter(Boolean))));
    child.stdin.on("error", () => undefined);
    child.stdin.end(paths.join("\0") + "\0");
  });
}

/** Gitstatus je Pfad (relativ zur Root) für einen Ordner. */
async function statusMap(root: string, dir: string): Promise<Map<string, NonNullable<TreeEntry["git"]>>> {
  const map = new Map<string, NonNullable<TreeEntry["git"]>>();
  const [show, out] = await Promise.all([
    gitOut(root, ["rev-parse", "--show-prefix"]),
    gitOut(root, ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--", dir || "."]),
  ]);
  const prefix = (show ?? "").trim();
  if (!out) return map;
  const parts = out.split("\0");
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i]!;
    if (entry.length < 4) continue;
    const xy = entry.slice(0, 2);
    let file = entry.slice(3);
    if (xy.includes("R") || xy.includes("C")) i++; // nächster Eintrag ist die Quelle
    if (prefix && file.startsWith(prefix)) file = file.slice(prefix.length);
    const state: NonNullable<TreeEntry["git"]> =
      xy === "??" ? "untracked" : xy.includes("U") || xy === "AA" || xy === "DD" ? "conflict" : xy.includes("D") ? "deleted" : xy.includes("A") ? "added" : "modified";
    map.set(file, state);
  }
  return map;
}

export interface TreeOptions {
  offset?: number;
  limit?: number;
  /** Ignoriertes (z. B. node_modules) einblenden — sonst nur gezählt. */
  ignored?: boolean;
}

/** Epic-Datei im Baum: Namenskonvention der Epic-Pakete (EPIC-P0…, EPIC-P43.5…). */
const EPIC_FILE = /^EPIC-[A-Za-z]?[0-9.]+.*\.md$/i;
/** Wie viel vom Dateianfang die Statuszeile / das Frontmatter enthält. */
const EPIC_HEAD_BYTES = 4096;
const BUG_FILE = /^bug-\d+.*\.md$/i;

type StatusDot = { epic: "done" | "code" | "wip" | "open" | "blocked"; text: string };

/* ADR-0089: blocked = „kann nicht weiter ohne Menschen“ (Abnahme/Entscheid).
 * Bewusst enges Vokabular — wird vor den übrigen Regeln geprüft, weil auch
 * abgeschlossene Formulierungen einen offenen Abnahme-Hinweis tragen können. */
const BLOCKED_STATE = /\bon hold\b|\bgesperrt\b|\bblockiert\b|\bfestgefahren\b|\bwartet auf (den )?nutzer\b/i;
const ACCEPTANCE_WORD = /\b((live|geräte|nutzer|handy|end)[ _-]?)?abnahmen?\b/i;
const PENDING_MARK = /\boffen\b|steht aus|ausstehend|nicht erreichbar/i;

/**
 * Nutzerauftrag 14.11.2026: Kategorie aus der Statuszeile einer EPIC-*.md.
 * Reihenfolge ist wichtig — „Code abgeschlossen“ enthält „abgeschlossen“,
 * „Umsetzung: gesperrt“ enthält „Umsetzung“. Der Klartext (`text`) geht mit
 * an die Oberfläche; die Kategorie ist Heuristik, kein Semantic-Parser.
 * blocked (ADR-0089): Sperr-/Entscheid-Vokabular oder Abnahme-Wort + Offen-Marker.
 */
export function epicStatusOf(head: string): StatusDot | null {
  const line = head.split("\n").find((l) => l.includes("**Status:**"));
  if (!line) return null;
  const text = line.replace(/\*\*Status:\*\*/, "").replace(/\*\*/g, "").trim().slice(0, 220);
  if (BLOCKED_STATE.test(text) || (ACCEPTANCE_WORD.test(text) && PENDING_MARK.test(text))) return { epic: "blocked", text };
  if (/code abgeschlossen|teilweise umgesetzt|exit offen/i.test(text)) return { epic: "code", text };
  if (/abgeschlossen|exit grün|fertiggestellt/i.test(text)) return { epic: "done", text };
  if (/in umsetzung|umsetzung: freigegeben/i.test(text)) return { epic: "wip", text };
  if (/\bumgesetzt\b|\bgebaut\b/i.test(text)) return { epic: "code", text };
  return { epic: "open", text };
}

/**
 * BUG-0189: Frontmatter `status:` einer bug-*.md → dieselben Punkt-Kategorien
 * wie Epics. Bekannt (bugs/README): done, in-progress, wont-fix.
 * ADR-0089: fixed → code (Fix liegt, Abnahme steht aus); blocked/needs-human/
 * needs-human-acceptance → blocked. Unbekanntes bleibt open (Fail-loud: nie
 * still als geschlossen; wont-fix ist ein Entscheid, kein Done).
 */
export function bugStatusOf(head: string): StatusDot | null {
  if (!head.startsWith("---")) return null;
  const end = head.indexOf("\n---", 3);
  if (end < 0) return null;
  const line = head.slice(3, end).split("\n").find((l) => /^\s*status\s*:/i.test(l));
  if (!line) return null;
  const text = line.replace(/^\s*status\s*:\s*/i, "").replace(/^["']|["']$/g, "").trim().slice(0, 220);
  if (!text) return null;
  const v = text.toLowerCase();
  if (v === "done") return { epic: "done", text };
  if (v === "in-progress" || v === "in arbeit" || v.startsWith("in arbeit")) return { epic: "wip", text };
  if (v === "fixed") return { epic: "code", text };
  if (v === "blocked" || v === "needs-human" || v === "needs-human-acceptance") return { epic: "blocked", text };
  return { epic: "open", text };
}

/** Epic-/Bug-Status für die Dateien einer Baumseite anreichern (nur sichtbare Seite, nie rekursiv). */
async function annotateEpics(root: string, entries: TreeEntry[]): Promise<void> {
  for (const e of entries) {
    if (e.kind !== "file" || e.blocked !== null) continue;
    const kind = EPIC_FILE.test(e.name) ? "epic" : BUG_FILE.test(e.name) ? "bug" : null;
    if (!kind) continue;
    if (e.size !== null && e.size > 256 * 1024) continue; // Status-MDs sind klein
    try {
      const handle = await open(resolve(root, e.path), "r");
      try {
        const buf = Buffer.alloc(EPIC_HEAD_BYTES);
        const { bytesRead } = await handle.read(buf, 0, buf.length, 0);
        const head = buf.subarray(0, bytesRead).toString("utf8");
        const hit = kind === "epic" ? epicStatusOf(head) : bugStatusOf(head);
        if (hit) {
          e.epic = hit.epic;
          e.epicStatus = hit.text;
        }
      } finally {
        await handle.close();
      }
    } catch {
      // Nicht lesbar bleibt unsichtbar markiert (kein Statuspunkt statt Fehler).
    }
  }
}

/**
 * ADR-0058 §2: ein Ordner, lazy und paginiert. Nie rekursiv; ignorierte Einträge
 * werden gezählt statt still verschwiegen; Links nach außen und `.git` sind sichtbar gesperrt.
 */
export async function listTree(root: string, path: string, identity: WorkspaceIdentity, options: TreeOptions = {}): Promise<TreeListing | null> {
  const dir = await containedPath(root, path);
  if (!dir || !(await stat(dir.real).then((s) => s.isDirectory(), () => false))) return null;
  const realRoot = await realpath(root);
  const names = await readdir(dir.real, { withFileTypes: true });
  const base = dir.rel;
  const isGit = (await gitOut(root, ["rev-parse", "--is-inside-work-tree"]))?.trim() === "true";
  const raw: TreeEntry[] = [];
  for (const d of names) {
    const rel = base ? `${base}/${d.name}` : d.name;
    const abs = resolve(dir.real, d.name);
    let kind: TreeEntry["kind"] = d.isDirectory() ? "dir" : d.isFile() ? "file" : d.isSymbolicLink() ? "symlink" : "other";
    let blocked: string | null = null;
    let symlink = false;
    let size: number | null = null;
    let mtimeMs: number | null = null;
    try {
      const l = await lstat(abs);
      size = l.isFile() ? l.size : null;
      mtimeMs = l.mtimeMs;
      if (l.isSymbolicLink()) {
        const target = await realpath(abs).catch(() => null);
        if (!target) blocked = "Link ins Leere";
        else if (target !== realRoot && !target.startsWith(realRoot + sep)) blocked = "Link zeigt aus dem Projekt heraus";
        else {
          const ts = await stat(target);
          kind = ts.isDirectory() ? "dir" : ts.isFile() ? "file" : "other";
          size = ts.isFile() ? ts.size : null;
          symlink = true;
        }
      }
    } catch {
      blocked = "nicht lesbar";
    }
    if (d.name === ".git") blocked = ".git-Interna sind gesperrt";
    raw.push({ name: d.name, path: rel, kind, size, mtimeMs, git: null, symlink, blocked, epic: null, epicStatus: null });
  }
  const [ignored, status] = isGit
    ? await Promise.all([ignoredSet(root, raw.filter((e) => e.name !== ".git").map((e) => e.path)), statusMap(root, base)])
    : [new Set<string>(), new Map<string, NonNullable<TreeEntry["git"]>>()];
  for (const e of raw) {
    if (ignored.has(e.path) || ignored.has(`${e.path}/`)) e.git = "ignored";
    else e.git = status.get(e.path) ?? status.get(`${e.path}/`) ?? ([...status.keys()].some((k) => k.startsWith(`${e.path}/`)) ? "modified" : null);
  }
  const hiddenCount = raw.filter((e) => e.git === "ignored").length;
  const shown = (options.ignored ? raw : raw.filter((e) => e.git !== "ignored")).sort(compareEntries);
  const limit = Math.min(Math.max(options.limit ?? TREE_PAGE_DEFAULT, 1), TREE_PAGE_MAX);
  const offset = Math.max(options.offset ?? 0, 0);
  const entries = shown.slice(offset, offset + limit);
  await annotateEpics(root, entries);
  return {
    identity,
    path: base,
    entries,
    total: shown.length,
    offset,
    nextOffset: offset + entries.length < shown.length ? offset + entries.length : null,
    filters: { ignored: options.ignored === true, ignoredHidden: options.ignored ? 0 : hiddenCount },
  };
}

