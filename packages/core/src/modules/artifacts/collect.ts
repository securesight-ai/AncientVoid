import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  ARTIFACTS_MAX,
  ARTIFACT_HASH_MAX_BYTES,
  isCodePath,
  type ArtifactOrigin,
  type ArtifactRef,
} from "@ancientvoid/contracts";
import { fileMeta, resolveFile } from "../code/index.ts";
import type { SnapshotResult } from "./snapshot.ts";

/**
 * EPIC-P92 (ADR-0130): was hat ein Zug im Arbeitsordner erzeugt? Reine
 * Funktionen über Dateisystem, Git und dem Ereignisstrom — nichts hier
 * journalisiert oder entscheidet Rechte; das tut die Session-Laufzeit.
 */

const execFileAsync = promisify(execFile);

/** Ordner, die nie Ergebnisse tragen: Abhängigkeiten, Bau- und Test-Reste. Verstecke (`.git`) sind schon über den Namen draußen. */
const ARTIFACT_PRUNED_DIRS: ReadonlySet<string> = new Set(["node_modules", "venv", "__pycache__", "target", "test-results", "playwright-report", "coverage"]);
/** Dateien, die ein Werkzeug nebenbei erzeugt — kein Ergebnis. */
const INTERMEDIATE = /^(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb|Cargo\.lock|poetry\.lock|uv\.lock|composer\.lock|Gemfile\.lock|Pipfile\.lock|mix\.lock|.*\.tsbuildinfo|.*\.log|npm-debug\.log.*|yarn-error\.log|\.DS_Store|Thumbs\.db)$/;

/** Startwerte — nach dem Messlauf (T92.3) geschärft. */
const ARTIFACT_SCAN_BUDGET_MS = 1500;
/** Nach dem Messlauf 29.11.2026 (T92.3): das Zeitbudget ist die eigentliche Schranke; die Dateizahl fängt nur Bäume mit billigen, aber unendlich vielen Dateien. */
const ARTIFACT_SCAN_MAX_FILES = 50_000;
const GIT_TIMEOUT_MS = 5000;
const GIT_MAX_BUFFER = 16 * 1024 * 1024;

export interface CollectArtifactsInput {
  root: string;
  sessionId: string;
  /** Zugfenster: nur Dateien mit `mtime` in `[sinceMs, untilMs]` gelten als „gefunden". */
  sinceMs: number;
  untilMs: number;
  /** Pfade aus Schreib-Werkzeugen des Zugs (relativ oder absolut innerhalb von `root`). */
  written?: readonly string[];
  /** Pfade, die der Agent in seiner Antwort benannt hat. Heben die Filter auf. */
  named?: readonly string[];
  /** Hashes früherer Ergebnisse dieser Session — dieselbe Datei wird nicht noch einmal gezeigt. */
  knownHashes?: ReadonlySet<string>;
  /** Commit-Referenz (Basis der Session): seitdem hinzugefügte, committete Dateien gelten als neu. */
  addedSinceRef?: string | null;
  budgetMs?: number;
  maxFiles?: number;
  /** Wurzelrelative Ordner, die nicht durchsucht werden — z. B. der Datadir des Hubs, liegt er im Arbeitsordner. */
  excludeDirs?: readonly string[];
}

/** Was die Session-Laufzeit braucht: suchen und sichern. Sie kennt nur diesen Hafen, nicht das Modul. */
export interface ArtifactCollector {
  collect(input: CollectArtifactsInput): Promise<CollectArtifactsResult>;
  /** EPIC-P92: ein Ergebnis dauerhaft sichern — fehlt, wenn der Hub keinen Anhang-Speicher hat. */
  snapshot?(input: { sessionId: string; root: string; path: string; name?: string }): Promise<SnapshotResult>;
}

export interface CollectArtifactsResult {
  artifacts: ArtifactRef[];
  omitted: number;
  reason: string | null;
}

interface Candidate {
  path: string;
  origin: ArtifactOrigin;
}

/** Werkzeuge, die eine Datei erzeugen oder ändern — dieselben Aliase wie die Chat-Schritte (`turns.ts` KIND_RULES). */
const WRITE_TOOLS = /^(write|create|create_file|write_file|edit|multiedit|str_replace|str_replace_editor|apply_patch|patch|update_file|notebookedit|create_file|overwrite)$/i;
const PATH_KEYS = ["file_path", "filePath", "path", "file", "files", "filename", "fileName"] as const;

/** Der Pfad, den ein Schreib-Werkzeug nennt — oder null bei jedem anderen Werkzeug. */
export function writtenPathsOfToolUse(event: { type: string; payload: Record<string, unknown> }): string[] {
  if (event.type !== "tool_use") return [];
  const p = event.payload;
  const name = typeof p.name === "string" ? p.name : typeof p.tool === "string" ? p.tool : "";
  const local = name.split(/\.|__|\//).at(-1) ?? name;
  if (!WRITE_TOOLS.test(local)) return [];
  const raw = p.input;
  const input = typeof raw === "string" ? safeParseRecord(raw) : raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: string[] = [];
  for (const key of PATH_KEYS) {
    const v = input[key];
    if (typeof v === "string" && v.trim()) out.push(v.trim());
    else if (Array.isArray(v)) for (const x of v) if (typeof x === "string" && x.trim()) out.push(x.trim());
  }
  return out;
}

function safeParseRecord(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const MD_LINK = /!?\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const BACKTICK = /`([^`\n]+)`/g;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Pfade, die ein Antworttext benennt: relative Markdown-Linkziele und Pfade in
 * Backticks. Alles mit Schema, `#`-Route, absolutem Anfang oder `..` zählt nicht —
 * was der Hub nicht ausliefern darf, wird nicht zum Versprechen.
 */
export function namedPathsOfText(text: string): string[] {
  const out: string[] = [];
  const take = (raw: string): void => {
    const t = raw.trim();
    if (!t || SCHEME.test(t) || t.startsWith("#") || t.startsWith("/") || t.includes("\\") || t.includes("\0")) return;
    if (t.split("/").includes("..")) return;
    if (!out.includes(t)) out.push(t);
  };
  for (const m of text.matchAll(MD_LINK)) take(m[1]!);
  for (const m of text.matchAll(BACKTICK)) {
    const t = m[1]!.trim();
    // Ein Pfad in Backticks hat einen Schrägstrich oder eine Endung — `npm test` nicht.
    if (/\s/.test(t)) continue;
    if (t.includes("/") || /\.[A-Za-z0-9]{1,8}$/.test(t)) take(t);
  }
  return out;
}

/** Relativer Pfad für einen Hinweis — absolute Pfade nur innerhalb der Wurzel; alles andere verworfen. */
export function relativeHint(root: string, hint: string): string | null {
  let p = hint.trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
  if (!p || p.includes("\0")) return null;
  if (isAbsolute(hint) || p.startsWith("/")) {
    const base = root.replace(/\\/g, "/").replace(/\/+$/, "");
    if (!p.startsWith(`${base}/`)) return null;
    p = p.slice(base.length + 1);
  }
  if (p.split("/").some((s) => !s || s === "..")) return null;
  return p;
}

function git(root: string, args: string[]): Promise<string | null> {
  return execFileAsync("git", ["-C", root, ...args], { timeout: GIT_TIMEOUT_MS, maxBuffer: GIT_MAX_BUFFER })
    .then((r) => r.stdout)
    .catch(() => null);
}

interface GitState {
  tracked: Set<string> | null;
  added: Set<string>;
}

/** Ein Aufruf für Getracktes, einer für seit der Basis Hinzugefügtes; ohne Git bleibt beides leer. */
async function gitState(root: string, addedSinceRef: string | null | undefined): Promise<GitState> {
  const listed = await git(root, ["ls-files", "-z"]);
  if (listed === null) return { tracked: null, added: new Set() };
  const tracked = new Set(listed.split("\0").filter(Boolean));
  const added = new Set<string>();
  if (addedSinceRef) {
    const diff = await git(root, ["diff", "--name-only", "-z", "--diff-filter=A", addedSinceRef]);
    if (diff !== null) for (const f of diff.split("\0")) if (f) added.add(f);
  }
  return { tracked, added };
}

async function sha256Of(real: string): Promise<string | null> {
  return new Promise((done) => {
    const hash = createHash("sha256");
    createReadStream(real)
      .on("data", (chunk: Buffer | string) => hash.update(chunk))
      .on("error", () => done(null))
      .on("end", () => done(hash.digest("hex")));
  });
}

const STAT_BATCH = 64;

/** Spaziergang mit Beschnitt; `stat` in Batches, zwischen den Batches wird die Kontrolle abgegeben. */
async function walk(root: string, sinceMs: number, untilMs: number, budgetMs: number, maxFiles: number, excludeDirs: readonly string[]): Promise<{ found: string[]; reason: string | null }> {
  const found: string[] = [];
  const start = performance.now();
  let seen = 0;
  let reason: string | null = null;
  const stack: { dir: string; rel: string }[] = [{ dir: root, rel: "" }];
  outer: while (stack.length > 0) {
    const { dir, rel } = stack.pop()!;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    const files: { real: string; rel: string }[] = [];
    for (const entry of entries) {
      // Verstecke und Abhängigkeits-/Bau-Ordner sind nie Ergebnis; Symlinks werden nicht gefolgt.
      if (entry.name.startsWith(".") || ARTIFACT_PRUNED_DIRS.has(entry.name)) continue;
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (excludeDirs.some((d) => relPath === d || relPath.startsWith(`${d}/`))) continue;
      if (entry.isDirectory()) {
        stack.push({ dir: join(dir, entry.name), rel: relPath });
        continue;
      }
      if (entry.isFile()) files.push({ real: join(dir, entry.name), rel: relPath });
    }
    for (let i = 0; i < files.length; i += STAT_BATCH) {
      if (performance.now() - start > budgetMs) {
        reason = "Zeitbudget überschritten";
        break outer;
      }
      const batch = files.slice(i, i + STAT_BATCH);
      const stats = await Promise.all(batch.map((f) => stat(f.real).catch(() => null)));
      for (let k = 0; k < batch.length; k++) {
        seen += 1;
        const st = stats[k];
        if (st?.isFile() && st.mtimeMs >= sinceMs && st.mtimeMs <= untilMs) found.push(batch[k]!.rel);
      }
      if (seen > maxFiles) {
        reason = "Dateigrenze erreicht";
        break outer;
      }
      await new Promise<void>((r) => setImmediate(r));
    }
  }
  return { found, reason };
}

/**
 * Die Ergebnisse eines Zugs. Reihenfolge der Quellen: benannt, geschrieben,
 * gefunden. Billige Filter (Name, Code-Liste, Git) laufen über alle Kandidaten,
 * teure (Auflösung, Hash, Meta) nur über die, die noch übrig sind.
 */
export async function collectArtifacts(input: CollectArtifactsInput): Promise<CollectArtifactsResult> {
  const budgetMs = input.budgetMs ?? ARTIFACT_SCAN_BUDGET_MS;
  const maxFiles = input.maxFiles ?? ARTIFACT_SCAN_MAX_FILES;
  const knownHashes = input.knownHashes ?? new Set<string>();
  const named = new Set<string>();
  for (const hint of input.named ?? []) {
    const rel = relativeHint(input.root, hint);
    if (rel) named.add(rel);
  }
  const written = new Set<string>();
  for (const hint of input.written ?? []) {
    const rel = relativeHint(input.root, hint);
    if (rel) written.add(rel);
  }

  const walkResult = await walk(input.root, input.sinceMs, input.untilMs, budgetMs, maxFiles, input.excludeDirs ?? []);
  const found = new Set(walkResult.found);
  const git = await gitState(input.root, input.addedSinceRef);

  const isNew = (path: string): boolean => {
    if (named.has(path)) return true;
    if (!git.tracked) return true; // ohne Git: das Zeitfenster ist alles, was wir wissen
    if (git.added.has(path)) return true;
    return !git.tracked.has(path);
  };
  const wanted = (path: string): boolean => {
    if (named.has(path)) return true;
    const base = path.split("/").pop() ?? path;
    if (base.startsWith(".") || INTERMEDIATE.test(base)) return false;
    if (isCodePath(path)) return false;
    return isNew(path);
  };

  const candidates: Candidate[] = [];
  const seen = new Set<string>();
  for (const [paths, origin] of [
    [named, "named"],
    [written, "written"],
    [found, "found"],
  ] as const) {
    for (const path of [...paths].sort()) {
      if (seen.has(path) || !wanted(path)) continue;
      // Gefundene müssen im Fenster liegen; Geschriebene und Benannte stehen über dem Fenster.
      if (origin === "found" && !found.has(path)) continue;
      seen.add(path);
      candidates.push({ path, origin });
    }
  }

  const shown = candidates.slice(0, ARTIFACTS_MAX);
  const artifacts: ArtifactRef[] = [];
  for (const candidate of shown) {
    const file = await resolveFile(input.root, candidate.path);
    if (!file) continue;
    const hash = file.size <= ARTIFACT_HASH_MAX_BYTES ? await sha256Of(file.real) : null;
    if (hash && knownHashes.has(hash) && candidate.origin !== "named") continue;
    const meta = await fileMeta(input.root, candidate.path, { kind: "session", sessionId: input.sessionId, root: input.root, branch: null, head: null, base: null });
    if (!meta) continue;
    artifacts.push({
      name: candidate.path.split("/").pop() ?? candidate.path,
      path: candidate.path,
      mimeType: meta.mime,
      bytes: meta.bytes,
      family: meta.family,
      origin: candidate.origin,
      hash,
    });
  }
  return { artifacts, omitted: Math.max(0, candidates.length - shown.length), reason: walkResult.reason };
}

