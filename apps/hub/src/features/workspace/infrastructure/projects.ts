import { lstat, mkdir, readdir, readFile, realpath, stat } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, posix, relative, resolve, sep, win32 } from "node:path";
import type { CreateProjectResult, DiscoveredProject, ProjectDiscoveryResult } from "../application/api.ts";
import { createNodeWorkspaceIo } from "./node-io.ts";

/**
 * EPIC-P106 T106.41 (PR 1/3): Projekte finden/anlegen und Pfadprüfung.
 * Pfad-Hilfen (BUG-0175 / BUG-0171) sind hier Strukturkopie von
 * `packages/core/src/platform/paths.ts` — Feature darf nicht `@ancientvoid/core`
 * importieren (Regel 3); bis platform selbst umzieht bleibt die Kopie.
 */

type PathStyle = "win32" | "posix";

function pathStyle(platform: NodeJS.Platform = process.platform): PathStyle {
  return platform === "win32" ? "win32" : "posix";
}

function pathWithin(child: string, parent: string, style: PathStyle = pathStyle()): boolean {
  const impl = style === "win32" ? win32 : posix;
  const rel = impl.relative(impl.resolve(parent), impl.resolve(child));
  if (rel === "") return true;
  if (impl.isAbsolute(rel)) return false;
  return rel.split(impl.sep)[0] !== "..";
}

async function nearestExistingAncestor(target: string): Promise<string | null> {
  let dir = resolve(target);
  for (;;) {
    try {
      await lstat(dir);
      return dir;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "ENOENT" && code !== "ENOTDIR" && code !== "ENAMETOOLONG") return null;
      const parent = dirname(dir);
      if (parent === dir) return null;
      dir = parent;
    }
  }
}

/** Verzeichnis mit HEAD und refs: `<pfad>/.git` bei einem Haupt-Checkout, bei einem
 * linked Worktree (BUG-0388) das Ziel der `gitdir:`-Zeile in der `.git`-Datei. */
async function gitDirOf(projectPath: string): Promise<{ gitDir: string; isWorktree: boolean } | null> {
  const dotGit = join(projectPath, ".git");
  try {
    if ((await lstat(dotGit)).isDirectory()) return { gitDir: dotGit, isWorktree: false };
    const match = (await readFile(dotGit, "utf8")).match(/^gitdir:\s*(.+)$/m);
    if (!match) return null;
    return { gitDir: resolve(projectPath, match[1]!.trim()), isWorktree: true };
  } catch {
    return null;
  }
}

async function readBranch(gitDir: string): Promise<string | null> {
  try {
    const head = await readFile(join(gitDir, "HEAD"), "utf8");
    const match = head.trim().match(/^ref:\s*refs\/heads\/(.+)$/);
    return match ? match[1]! : null;
  } catch {
    return null;
  }
}

type GitFacts = Pick<DiscoveredProject, "branch" | "isGit" | "isWorktree" | "worktreeOf">;

async function describeGit(projectPath: string): Promise<GitFacts> {
  const located = await gitDirOf(projectPath);
  if (!located) return { branch: null, isGit: false, isWorktree: false, worktreeOf: null };
  // `<haupt>/.git/worktrees/<name>` — der Haupt-Checkout liegt drei Ebenen über dem gitdir.
  const { gitDir, isWorktree } = located;
  return {
    branch: await readBranch(gitDir),
    isGit: true,
    isWorktree,
    worktreeOf: isWorktree && basename(dirname(gitDir)) === "worktrees" ? dirname(dirname(dirname(gitDir))) : null,
  };
}

/** Muster aus projectIgnore: exakter Ordnername oder Präfix mit \`*\` am Ende (BUG-0388). */
function matchesIgnore(name: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => (pattern.endsWith("*") ? name.startsWith(pattern.slice(0, -1)) : name === pattern));
}

export async function discoverProjects(roots: readonly string[], ignore: readonly string[] = []): Promise<ProjectDiscoveryResult> {
  const projects: DiscoveredProject[] = [];
  const warnings: string[] = [];

  for (const root of roots) {
    let entries;
    try {
      entries = await readdir(root, { withFileTypes: true });
    } catch (err) {
      warnings.push(`projectRoots entry "${root}" is not readable: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".") || matchesIgnore(entry.name, ignore)) continue;
      const full = join(root, entry.name);
      // Absicht (BUG-0172): auch Ordner ohne `.git` werden angeboten. Vorher galten
      // sie als „kein Projekt“ — lokal ohne Git zu arbeiten war damit nicht auffindbar.
      // Symlinks bleiben draußen (Dirent folgt nicht): depth 1, keine Ausgange.
      if (!entry.isDirectory()) continue;
      projects.push({ path: full, name: entry.name, ...(await describeGit(full)) });
    }
  }
  // Der Bezug zählt nur, wenn der Haupt-Checkout selbst ein Eintrag dieser Liste ist.
  const paths = new Set(projects.map((p) => p.path));
  for (const p of projects) {
    if (p.worktreeOf !== null && !paths.has(p.worktreeOf)) p.worktreeOf = null;
  }
  // Git-Repos zuerst: sie haben eine Branch-Anzeige und sind die vertraute Auswahl.
  projects.sort((a, b) => Number(b.isGit) - Number(a.isGit) || a.name.localeCompare(b.name));
  // K5-atem: eine Wurzel wie das Home-Verzeichnis kann tausende Ordner haben. Die
  // Liste wird gekürzt, aber der Hinweis macht es sichtbar — nie still schweigen.
  const CAP = 200;
  if (projects.length > CAP) {
    warnings.push(`Projektliste auf die ersten ${CAP} Einträge gekürzt (${projects.length} Ordner gefunden) — engere projectRoots setzen`);
    projects.length = CAP;
  }
  return { projects, warnings };
}

/**
 * T1.5-4 (security, not optional — AC-P1.5-5): when projectRoots is
 * configured, a session's project path must resolve inside one of them.
 * Resolves symlinks on both sides (ADR-0001's allowlist pattern: never
 * trust a client-supplied path at face value) so a symlink inside an
 * allowed root pointing outside it is rejected, not silently followed.
 * An empty `roots` list means unconfigured — preserves pre-T1.5-4
 * behavior (any path allowed) so existing configs don't break.
 *
 * BUG-0171: a leaf that does not exist yet is allowed as long as its
 * nearest existing ancestor is inside an allowed root — that is exactly
 * the "neuer Ordner, in dem ich eine Session starten will"-Fall. Before,
 * `realpath()` threw on the missing leaf and the answer was "outside the
 * configured projectRoots", which was untrue. The remaining (lexical) tail
 * may not escape through `..`, and a symlink on the way is still resolved
 * and rejected when it points out of the root.
 */
export async function isProjectPathAllowed(projectPath: string, roots: readonly string[]): Promise<boolean> {
  if (roots.length === 0) return true;
  const anchor = await nearestExistingAncestor(projectPath);
  if (!anchor) return false;
  let realAnchor: string;
  try {
    realAnchor = await realpath(anchor);
  } catch {
    return false;
  }
  const tail = relative(anchor, resolve(projectPath));
  if (tail === "..") return false;
  if (tail.startsWith(`..${sep}`) || isAbsolute(tail)) return false;
  const candidate = tail ? join(realAnchor, tail) : realAnchor;
  for (const root of roots) {
    let realRoot: string;
    try {
      realRoot = await realpath(root);
    } catch {
      continue;
    }
    if (pathWithin(candidate, realRoot)) return true;
  }
  return false;
}

/**
 * BUG-0171: a session target inside an allowed root may not exist yet — the
 * user wants to start a session in a fresh folder and have AncientVoid create
 * it. Exactly one level is created (the leaf): a typo must not build a whole
 * tree. A path that looks absolute but has no drive on Windows (`/coding`
 * resolves drive-relative to `E:\coding`, silently) is rejected with an honest
 * message instead of being quietly created.
 */
export async function ensureProjectDir(projectPath: string, roots: readonly string[]): Promise<{ created: boolean; path: string }> {
  const driveOrUnc = /^[a-zA-Z]:[\\/]|^\\\\/;
  const absolut = pathStyle() === "win32" ? driveOrUnc.test(projectPath) : projectPath.startsWith("/");
  if (!absolut) {
    // Ohne konfigurierte Wurzeln ist jeder Pfad bewusst erlaubt (BUG-0153), und
    // Treiber-Tests arbeiten mit "/tmp" — dort legen wir nichts an und prüfen
    // nichts, das war vor dieser Kette so und soll so bleiben.
    if (roots.length === 0) return { created: false, path: resolve(projectPath) };
    // Mit Wurzeln wird ein laufwerkloser Pfad ("/coding") zur laufwerksrelativen
    // Falle: er landet je nach Laufwerk des Prozesses woanders — genau der Weg,
    // den BUG-0175 auf Windows versteckt hatte.
    throw new Error(`Projektpfad muss vollstaendig (absolut) angegeben werden: "${projectPath}" — auf Windows mit Laufwerksbuchstaben, z. B. "E:\\Coding\\projekt"`);
  }
  const target = resolve(projectPath);
  // stat, nicht lstat: Symlink-/Junction-Ordner waren vor dieser Kette erlaubt
  // (isProjectPathAllowed löst sie per realpath auf); lstat hätte sie als
  // "kein Ordner" abgelehnt — Regression aus dem PR-Review.
  const leaf = await stat(target).catch(() => null);
  if (leaf?.isDirectory()) return { created: false, path: target };
  if (leaf) throw new Error(`"${target}" existiert, ist aber kein Ordner.`);
  if (!(await isProjectPathAllowed(target, roots))) {
    throw new Error(`Projektpfad liegt außerhalb der konfigurierten projectRoots: ${target}`);
  }
  const parent = resolve(target, "..");
  if (!(await stat(parent).then((s) => s.isDirectory(), () => false))) {
    throw new Error(`Ordner existiert nicht, und sein Elternordner auch nicht: ${parent}`);
  }
  await mkdir(target);
  return { created: true, path: target };
}

const PROJECT_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export async function createProject(
  roots: readonly string[],
  name: string,
  init?: { git: (args: string[], cwd: string) => Promise<{ code: number; stderr: string }> },
): Promise<CreateProjectResult> {
  if (!PROJECT_NAME_RE.test(name)) {
    throw new Error(`Ungültiger Projektname: "${name}" (erlaubt: Buchstaben, Ziffern, . _ -, max 64 Zeichen; keine Pfade)`);
  }
  if (roots.length === 0) {
    throw new Error("Keine projectRoots konfiguriert — Projekt-Anlegen nicht möglich.");
  }
  const root = roots[0]!;
  const projectPath = join(root, name);
  // Path traversal defence: name contains no separators by regex, but belt-and-braces.
  const realRoot = await realpath(root);
  if (!(projectPath + sep).startsWith(realRoot + sep) && projectPath !== realRoot) {
    throw new Error("Projektpfad liegt außerhalb der projectRoots.");
  }
  const hasGit = await stat(join(projectPath, ".git")).then(() => true, () => false);
  if (hasGit) {
    return { created: false, project: { path: projectPath, name, ...(await describeGit(projectPath)) } };
  }
  const exists = await stat(projectPath).then(() => true, () => false);
  if (exists) {
    throw new Error(`Verzeichnis "${name}" existiert bereits ohne .git — nicht über den Hub überschreiben.`);
  }
  await mkdir(projectPath, { recursive: true });
  const git = init?.git ?? ((args, cwd) => createNodeWorkspaceIo().spawnGit(args, cwd));
  const r = await git(["init", "--initial-branch=main"], projectPath);
  if (r.code !== 0) {
    throw new Error(`git init fehlgeschlagen: ${r.stderr.slice(0, 200)}`);
  }
  return { created: true, project: { path: projectPath, name, branch: "main", isGit: true, isWorktree: false, worktreeOf: null } };
}

/** Für Tests, die den Windows-Pfadstil brauchen (Spiegel zu core pathStyle). */
export { pathStyle };
