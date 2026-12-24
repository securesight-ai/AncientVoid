import type { SessionDiff } from "../application/ports.ts";
import {
  collapseForK3,
  parseHunks,
  parseNumstat,
  splitByFileBlocks,
  type DiffCommit,
  type DiffHunk,
  type SessionDiffFile,
  type SessionDiffResult,
} from "../domain/session-diff.ts";
import { commitDiffs } from "./commit-diffs.ts";
import { commitFilePatch, commitsSince, gitHeadSha, realGitDiff } from "./git-diff.ts";

// T1.6-4/T1.6-5 → T2.2 (EPIC-P2): shared by the Bericht tab's "Dateien
// geändert" count and the Diff tab's full patch view — one real git call,
// not two.
//
// T2.2 real upgrade over the T1.6 stopgap:
//  - diffs against the session's real `base_sha` (T2.1's worktree base)
//    when one exists, not just "HEAD of whatever's currently checked out"
//    — the whole point of worktree isolation is a stable diff base that
//    doesn't move under the session.
//  - structured per-file hunks with git's own real function-context
//    heuristic (the text git itself appends after the second `@@` on a
//    hunk header, e.g. `@@ -12,3 +12,4 @@ function foo() {`) — reused
//    as the "Funktions-Anker", not a hand-rolled ctags/regex parser
//    invented for this task. It is genuinely absent for some hunks/
//    languages (git has no built-in pattern for every language, and the
//    very first hunk of a brand-new file has no preceding context) —
//    `functionContext: null` in that case, never guessed.
//  - K3: payload over 50 KB collapses each hunk's body to a short preview
//    (header + function anchor stay), with `collapsed: true` — the PWA's
//    expand-on-tap re-fetches that one hunk in full via getSessionFileHunks().
const K3_THRESHOLD_BYTES = 50_000;
const MAX_PATCH_BYTES = 200_000;
/** AC-P2-1: Sessions mit extrem vielen Commits kappen wir hier — ältere
 * bleiben über `commitsTruncated` sichtbar benannt, nie still verschwunden. */
const MAX_COMMITS = 200;

export async function getSessionDiff(projectPath: string, worktreeBaseSha?: string | null): Promise<SessionDiffResult> {
  // `diff HEAD` alone only shows unstaged changes — a file already
  // `git add`ed (but not committed) would silently disappear from the
  // report (real bug, caught by this module's own test against a real
  // repo). Diffing against `worktreeBaseSha` when the session is
  // isolated (T2.1) shows everything since the session's real base,
  // committed or not — that's what "what did this session change" means
  // once every session commits on its own branch. Seit AC-P2-1 ist der
  // committete Teil davon in `commits[]` gegliedert; `files` trägt nur
  // noch den uncommitteten Rest seit HEAD.
  const baseRef = worktreeBaseSha ?? "HEAD";
  try {
    const workdir = await realGitDiff(projectPath, "HEAD");
    const metas = baseRef === "HEAD" ? [] : await commitsSince(projectPath, baseRef);
    const commitsTruncated = metas.length > MAX_COMMITS;
    let commits: DiffCommit[] = [];
    const commitPatches: string[] = [];
    const shown = metas.slice(0, MAX_COMMITS);
    const parts = await commitDiffs(projectPath, shown.map((meta) => meta.sha));
    for (const [i, meta] of shown.entries()) {
      const { files, patch, oversize } = parts[i]!;
      commitPatches.push(patch);
      // Ein Teilbefund (zu gross) zaehlt als Abschnitt — er ist die Nachricht, nicht der Ballast.
      if (files.length > 0 || oversize) commits.push({ ...meta, files, ...(oversize ? { oversize } : {}) });
    }
    const statFiles = parseNumstat(workdir.numstat);
    if (statFiles.length === 0 && commits.length === 0) {
      return { files: [], commits: [], patch: "", truncated: false, baseRef, error: "keine Änderungen im Arbeitsverzeichnis" };
    }
    const perFileBlocks = splitByFileBlocks(workdir.patch);
    // K3 gilt für die ganze Antwort: Workdir- UND Commit-Abschnitte
    // kollabieren gemeinsam, sobald die Summe aller Patches über der
    // Schwelle liegt (AC-P2-2 misst die gesamte initiale Payload).
    const totalBytes =
      Buffer.byteLength(workdir.patch, "utf8") + commitPatches.reduce((sum, p) => sum + Buffer.byteLength(p, "utf8"), 0);
    const overK3 = totalBytes > K3_THRESHOLD_BYTES;
    const files: SessionDiffFile[] = statFiles.map((f, i) => {
      const raw = perFileBlocks[i];
      const hunks = raw ? parseHunks(raw) : [];
      return { ...f, hunks: overK3 ? collapseForK3(hunks) : hunks };
    });
    if (overK3) {
      commits = commits.map((c) => ({ ...c, files: c.files.map((f) => ({ ...f, hunks: collapseForK3(f.hunks) })) }));
    }
    // Legacy-Rohtext (liest keine PWA-Komponente seit T2.3): committete
    // Patches vor den uncommitteten, in chronologischer Reihenfolge —
    // inhaltlich äquivalent zu einem `git diff baseRef`, nur bereits
    // berechnet, statt einen dritten git-Aufruf zu machen.
    const fullPatch = commitPatches.join("") + workdir.patch;
    const truncatedPatch = totalBytes > MAX_PATCH_BYTES;
    // T2.9/AC-P2-2 real gap found while building the K3 gate test: `patch`
    // used to stay capped at MAX_PATCH_BYTES (200 KB) independently of
    // `overK3`'s 3-line hunk collapse — for a genuinely huge diff the
    // *response* could still land near 200 KB even though every hunk in
    // `files` was already collapsed, defeating AC-P2-2's "initial payload
    // ≤ 50 KB" entirely. Nothing in the PWA reads `.patch` since T2.3
    // moved rendering onto the structured `hunks` (verified: no
    // `apps/pwa/src/*.tsx` references `.patch`), so once hunks are
    // already collapsed there is nothing left for the raw text to usefully
    // carry — it's dropped instead of independently truncated.
    return {
      files,
      commits,
      ...(commitsTruncated ? { commitsTruncated } : {}),
      patch: overK3 ? "" : truncatedPatch ? fullPatch.slice(0, MAX_PATCH_BYTES) : fullPatch,
      truncated: truncatedPatch || overK3,
      baseRef,
    };
  } catch (err) {
    // Most common real case: projectPath isn't a git repo at all (dummy
    // sessions in tests, or a plain non-repo directory) — a named error,
    // not a thrown 500 or a dishonest empty-but-successful result.
    const message = err instanceof Error ? err.message : String(err);
    return { files: [], commits: [], patch: "", truncated: false, baseRef, error: `git diff fehlgeschlagen: ${message.slice(0, 200)}` };
  }
}

/**
 * T2.2 expand-on-tap: recomputes one file's hunks in full (never
 * collapsed), for the PWA to fetch after a K3-collapsed hunk is tapped.
 * Mit `commitSha` (AC-P2-1) wird der Hunk gegen DIESEN Commit geladen
 * (`sha^..sha`) — ein Kollaps im Commit-Abschnitt expandiert also gegen
 * den Commit, nicht gegen das Arbeitsverzeichnis.
 */
export async function getSessionFileHunks(
  projectPath: string,
  filePath: string,
  worktreeBaseSha?: string | null,
  commitSha?: string,
): Promise<DiffHunk[]> {
  const patch = commitSha
    ? await commitFilePatch(projectPath, commitSha, filePath)
    : (await realGitDiff(projectPath, worktreeBaseSha ?? "HEAD", filePath)).patch;
  const [raw] = splitByFileBlocks(patch);
  return raw ? parseHunks(raw) : [];
}

/** Die git-Bindung des Ports `SessionDiff` — composition reicht sie an sessions, code und reviews. */
/** EPIC-P117 T117.12: HEAD des Arbeitsorts — ohne Commit null. */
async function getSessionHeadSha(projectPath: string): Promise<string | null> {
  try {
    return await gitHeadSha(projectPath);
  } catch {
    return null;
  }
}

export const gitSessionDiff: SessionDiff = { diff: getSessionDiff, fileHunks: getSessionFileHunks, headSha: getSessionHeadSha };
