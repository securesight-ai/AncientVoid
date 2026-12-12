import { execFile } from "node:child_process";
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

/**
 * BUG-0020: `git diff <base>` ignores files nobody staged — exactly what an
 * agent leaves behind when it creates a file. Each untracked, not ignored
 * file is diffed against /dev/null and appended in the same numstat/patch
 * shape as the tracked diff (fixed a/ b/ prefixes, whatever the user's
 * diff.mnemonicPrefix says).
 */
async function untrackedDiff(projectPath: string, pathArgs: string[]): Promise<{ numstat: string; patch: string }> {
  const { stdout } = await execFileAsync(
    "git",
    ["-C", projectPath, "ls-files", "--others", "--exclude-standard", "-z", ...pathArgs],
    { timeout: 5000, maxBuffer: 4 * 1024 * 1024 },
  );
  const files = stdout.split("\0").filter(Boolean).slice(0, MAX_UNTRACKED_FILES);
  let numstat = "";
  let patch = "";
  for (const file of files) {
    const stat = await noIndexDiff(projectPath, ["--numstat", "--", "/dev/null", file]);
    const [add = "0", del = "0"] = stat.split("\t");
    numstat += `${add}\t${del}\t${file}\n`;
    const body = await noIndexDiff(projectPath, ["--src-prefix=a/", "--dst-prefix=b/", "--", "/dev/null", file]);
    patch += body.replace(/^diff --git .*$/m, `diff --git a/${file} b/${file}`);
  }
  return { numstat, patch };
}
