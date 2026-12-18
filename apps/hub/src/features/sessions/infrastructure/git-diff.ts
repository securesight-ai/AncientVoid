import { execFile } from "node:child_process";
import { copyFile, link, lstat, mkdir, mkdtemp, readlink, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { parseHunks, parseNumstat, splitByFileBlocks, type DiffCommit, type SessionDiffFile } from "../domain/session-diff.ts";

const execFileAsync = promisify(execFile);

export interface CommitMeta {
  sha: string;
  shortSha: string;
  author: string;
  date: string;
  subject: string;
}

/** HEAD des Arbeitsorts — der Stand, den der Bezug einer Zweitmeinung mit `headSha` nennt (ADR-0155 §1). Ohne Commit gibt es keinen (Wurf). */
export async function gitHeadSha(workdir: string): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-C", workdir, "rev-parse", "--verify", "HEAD"], { timeout: 5000 });
  const sha = stdout.trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`kein Commit im Arbeitsort ${workdir}`);
  return sha;
}

/** `git log baseRef..HEAD` als Metadaten-Liste, ältester zuerst. Schlägt in
 * einem Repo ohne jeden Commit fehl — Aufrufer fängt das (hier: über den
 * gemeinsamen try/catch in getSessionDiff). */
export async function commitsSince(projectPath: string, baseRef: string): Promise<CommitMeta[]> {
  const { stdout } = await execFileAsync(
    "git",
    ["-C", projectPath, "log", `${baseRef}..HEAD`, "--reverse", "--format=%H%x1f%h%x1f%an%x1f%aI%x1f%s"],
    { timeout: 5000, maxBuffer: 1024 * 1024 },
  );
  return stdout
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [sha, shortSha, author, date, ...subject] = line.split("\x1f");
      return { sha: sha!, shortSha: shortSha!, author: author!, date: date!, subject: subject.join("\x1f") };
    });
}

/** Groessenkante pro Commit: darueber ist der Patch in einer Handy- wie PC-Ansicht nicht
 * mehr lesbar — also lieber Zahl + Befund als ein Volltext, der alles kippt (BUG-0204). */
const COMMIT_DIFF_MAX_LINES = 4000;

/** Git's leerer Baum (Konstante): der Baum, gegen den ein Wurzel-Commit diffet. */
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

/**
 * Basis für `sha^..sha` (BUG-0202): ein Wurzel-Commit hat keine Eltern-Revision, `sha^`
 * ist dann ein Fatal — und ein einziger solcher Commit im Bereich ließ bisher den
 * gesamten Änderungsdiff ausfallen. Für ihn wird gegen den leeren Baum gediffelt.
 */
async function parentOrEmptyTree(projectPath: string, sha: string): Promise<string> {
  try {
    await execFileAsync("git", ["-C", projectPath, "rev-parse", "--verify", "--quiet", `${sha}^`], { timeout: 5000 });
    return `${sha}^`;
  } catch {
    return EMPTY_TREE;
  }
}

/** Per-Commit-Diff `sha^..sha` in derselben Struktur wie der Workdir-Teil.
 * Untracked-Handling ist hier bewusst unnötig: Committetes liegt per
 * Definition im Baum. */
export async function commitFiles(
  projectPath: string,
  sha: string,
): Promise<{ files: SessionDiffFile[]; patch: string; oversize?: DiffCommit["oversize"] }> {
  const basis = await parentOrEmptyTree(projectPath, sha);
  let numstat: string;
  try {
    ({ stdout: numstat } = await execFileAsync("git", ["-C", projectPath, "diff", "--numstat", basis, sha], {
      timeout: 5000,
      maxBuffer: 4 * 1024 * 1024,
    }));
  } catch {
    // Selbst die Dateiliste war zu gross (oder der Aufruf scheiterte): als Befund
    // ausweisen, damit die uebrigen Commits erhalten bleiben.
    return { files: [], patch: "", oversize: { files: null, changedLines: null } };
  }
  const stat = parseNumstat(numstat);
  const geaenderteZeilen = stat.reduce((sum, f) => sum + f.additions + f.deletions, 0);
  if (geaenderteZeilen > COMMIT_DIFF_MAX_LINES) {
    return {
      files: [],
      patch: "",
      oversize: { files: stat.length, changedLines: geaenderteZeilen },
    };
  }
  const { stdout: patch } = await execFileAsync("git", ["-C", projectPath, "diff", basis, sha], {
    timeout: 5000,
    maxBuffer: 8 * 1024 * 1024,
  });
  const blocks = splitByFileBlocks(patch);
  const files = stat.map((f, i) => ({ ...f, hunks: parseHunks(blocks[i] ?? "") }));
  return { files, patch };
}

/** Roher Patch einer Datei in genau einem Commit (`sha^..sha`). */
export async function commitFilePatch(projectPath: string, commitSha: string, filePath: string): Promise<string> {
  const basis = await parentOrEmptyTree(projectPath, commitSha);
  const { stdout } = await execFileAsync(
    "git",
    ["-C", projectPath, "diff", basis, commitSha, "--", filePath],
    { timeout: 5000, maxBuffer: 8 * 1024 * 1024 },
  );
  return stdout;
}

export async function realGitDiff(
  projectPath: string,
  baseRef: string,
  pathFilter?: string,
): Promise<{ numstat: string; patch: string }> {
  const pathArgs = pathFilter ? ["--", pathFilter] : [];
  const { stdout: numstat } = await execFileAsync(
    "git",
    ["-C", projectPath, "diff", baseRef, "--numstat", ...pathArgs],
    { timeout: 5000, maxBuffer: 4 * 1024 * 1024 },
  );
  const { stdout: patch } = await execFileAsync("git", ["-C", projectPath, "diff", baseRef, ...pathArgs], {
    timeout: 5000,
    maxBuffer: 8 * 1024 * 1024,
  });
  const untracked = await untrackedDiff(projectPath, pathArgs);
  return { numstat: numstat + untracked.numstat, patch: patch + untracked.patch };
}

/** Untracked files beyond this count are left out of the diff. */
const MAX_UNTRACKED_FILES = 200;

/** `git diff --no-index` exits 1 when the files differ — that is its
 * success case, with the diff on stdout. */
async function noIndexDiff(projectPath: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync("git", ["-C", projectPath, "diff", "--no-index", ...args], {
      timeout: 5000,
      maxBuffer: 8 * 1024 * 1024,
    });
    return stdout;
  } catch (err) {
    const failure = err as { code?: unknown; stdout?: unknown };
    if (failure.code === 1 && typeof failure.stdout === "string") return failure.stdout;
    throw err;
  }
}

/** Dateiname in Git's C-Notation (`"umlu\303\244.txt"`, `core.quotePath`), ohne Anführungszeichen. */
function cQuoted(path: string): string {
  const named: Record<number, string> = { 7: "a", 8: "b", 9: "t", 10: "n", 11: "v", 12: "f", 13: "r" };
  return Array.from(Buffer.from(path), (byte) =>
    named[byte] !== undefined ? `\\${named[byte]}` : byte === 0x22 || byte === 0x5c ? `\\${String.fromCharCode(byte)}` : byte < 0x20 || byte > 0x7e ? `\\${byte.toString(8).padStart(3, "0")}` : String.fromCharCode(byte),
  ).join("");
}

/** Zweite Kopie einer untracked Datei für den Spiegel-Ordner: gleicher Modus
 * (ausführbar, Symlink), ohne den Inhalt zu kopieren, solange die Platte es hergibt. */
async function mirrorEntry(source: string, target: string): Promise<void> {
  try {
    await link(source, target);
  } catch {
    const stat = await lstat(source);
    if (stat.isSymbolicLink()) await symlink(await readlink(source), target);
    else await copyFile(source, target);
  }
}

/**
 * BUG-0020: `git diff <base>` ignores files nobody staged — exactly what an
 * agent leaves behind when it creates a file. Each untracked, not ignored
 * file is diffed against /dev/null and appended in the same numstat/patch
 * shape as the tracked diff (fixed a/ b/ prefixes, whatever the user's
 * diff.mnemonicPrefix says).
 *
 * BUG-0399: `--no-index` takes exactly two paths, so one call per file cost
 * 2N+1 processes. Git also compares two directories in one process: an empty
 * one against a mirror of the untracked files. Same repository config (run
 * from the project), same output per file — only the paths carry the mirror
 * prefix and are mapped back. Five processes for the whole workdir diff
 * (two for tracked changes, the listing, two for the untracked batch),
 * however many files.
 */
async function untrackedDiff(projectPath: string, pathArgs: string[]): Promise<{ numstat: string; patch: string }> {
  const { stdout } = await execFileAsync(
    "git",
    ["-C", projectPath, "ls-files", "--others", "--exclude-standard", "-z", ...pathArgs],
    { timeout: 5000, maxBuffer: 4 * 1024 * 1024 },
  );
  const files = stdout.split("\0").filter(Boolean).slice(0, MAX_UNTRACKED_FILES);
  if (files.length === 0) return { numstat: "", patch: "" };
  const root = await mkdtemp(join(tmpdir(), "ancientvoid-untracked-"));
  try {
    const empty = join(root, "e");
    const mirror = join(root, "u");
    await mkdir(empty);
    await Promise.all(
      files.map(async (file) => {
        const target = join(mirror, file);
        await mkdir(dirname(target), { recursive: true });
        await mirrorEntry(join(projectPath, file), target);
      }),
    );
    const args = ["--", empty, mirror];
    const stat = await noIndexDiff(projectPath, ["--numstat", "-z", ...args]);
    const body = await noIndexDiff(projectPath, ["--src-prefix=a/", "--dst-prefix=b/", ...args]);
    // `-z` liefert die Pfade unbequottet; Git gibt die Ordner aus, wie sie übergeben wurden.
    const prefix = `${mirror}/`;
    const fields = stat.split("\0").filter(Boolean);
    const names: string[] = [];
    let numstat = "";
    for (let i = 0; fields[i] !== undefined; ) {
      const [add = "0", del = "0"] = fields[i]!.split("\t");
      i += 1;
      while (fields[i] !== undefined && !fields[i]!.startsWith(prefix)) i += 1;
      const name = fields[i]!.slice(prefix.length);
      names.push(name);
      numstat += `${add}\t${del}\t${name}\n`;
      i += 1;
    }
    // Git gibt die Dateien bei --numstat und im Patch in derselben Reihenfolge aus.
    const patch = splitByFileBlocks(body)
      .map((rawBlock, n) => {
        const block = rawBlock;
        const name = names[n]!;
        // `+++ b/<Spiegel>/<Datei>` trägt noch den Spiegelordner — neu setzen statt kürzen,
        // Git quottet den Pfad als Ganzes und schreibt `/` mal roh, mal `\/`.
        const label = block.replace(
          /^(\+\+\+ )(.*)$/m,
          (_line: string, head: string, rest: string) =>
            rest.endsWith('"') ? `${head}"b/${cQuoted(name)}"` : `${head}b/${name}`,
        );
        return `diff --git a/${name} b/${name}` + label.replace(/^Binary files .*$/m, `Binary files /dev/null and b/${name} differ`);
      })
      .join("");
    return { numstat, patch };
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
