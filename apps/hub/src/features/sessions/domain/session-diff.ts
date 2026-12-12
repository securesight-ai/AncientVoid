/**
 * Änderungsdiff einer Session — Ergebnisform und reine Parser über git-Ausgabe
 * (`--numstat`, Unified Diff). Kein git, kein IO: das macht
 * `infrastructure/session-diff.ts`.
 */

const HUNK_PREVIEW_LINES = 3;

export interface DiffHunk {
  header: string;
  functionContext: string | null;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  body: string;
  /** true when `body` is a preview, not the full hunk (K3). */
  collapsed: boolean;
}

export interface SessionDiffFile {
  path: string;
  additions: number;
  deletions: number;
  binary: boolean;
  hunks: DiffHunk[];
}

/** AC-P2-1: ein Commit seit baseRef, ältester zuerst, mit seinem eigenen
 * per-File-Diff (`sha^..sha`) — die Diff-Ansicht zeigt so einen Abschnitt
 * pro Commit statt einen gemischten Klumpen. Commits ohne eigene Änderungen
 * (z. B. Merges) tauchen hier nicht auf: ein Abschnitt zeigt Änderungen. */
export interface DiffCommit {
  sha: string;
  shortSha: string;
  author: string;
  /** ISO-8601, Autor-Datum wie im git log. */
  date: string;
  subject: string;
  files: SessionDiffFile[];
  /**
   * BUG-0204: Commit-Diff ueber der Groessenkante. Die Dateiliste bleibt zaehlbar,
   * die Patches werden bewusst nicht geladen — null heisst „selbst die Liste war zu
   * gross“. Ohne dieses Feld kippte ein einzelner ubergrosser Commit den ganzen View.
   */
  oversize?: { files: number | null; changedLines: number | null };
}

export interface SessionDiffResult {
  /** ADR-0057: bei „Projekt direkt“ — Pfade, die beim Start schon geändert waren (gehören nicht der Session),
   * und ob HEAD/Branch seither gewandert sind. Fehlt bei Worktree-Sessions. */
  baseline?: { dirtyAtStart: string[]; dirtyTruncated: boolean; headAtStart: string | null; branchAtStart: string | null };
  /** Seit AC-P2-1 ausschließlich der NICHT committete Rest seit HEAD
   * (inkl. untracked, BUG-0020) — der committete Teil liegt in `commits[]`.
   * Ohne Commits im Bereich ist das exakt die alte Form. */
  files: SessionDiffFile[];
  /** AC-P2-1: Commits seit baseRef, ältester zuerst. */
  commits: DiffCommit[];
  /** true, wenn mehr als MAX_COMMITS Commits existierten — dann fehlen
   * die ältesten, sichtbar benannt statt still gedroppt. */
  commitsTruncated?: boolean;
  patch: string;
  /** true if either the raw patch text was capped (pre-T2.2 behavior) or
   * any hunk was collapsed under K3 — "not everything is in this payload". */
  truncated: boolean;
  /** The ref this diff was computed against — the session's real
   * base_sha (T2.1) when the session is worktree-isolated, else the
   * literal string "HEAD" (pre-P2 fallback, still real git, just not
   * pinned to a stable base). */
  baseRef: string;
  /** Set when the project isn't a git repo (or has no changes) — a real,
   * named reason, never a silently empty result pretending nothing changed. */
  error?: string;
}

const HUNK_HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/;

/**
 * Splits one file's raw `git diff` body into structured hunks.
 *
 * Real bug found by T2.9's own K3 payload-size gate test: an earlier
 * version of this function accumulated each hunk's lines in a working
 * `bodyLines: string[]` field on the same object that got pushed into the
 * result (`{ ...current, body: current.bodyLines.join("\n") }`) — the
 * spread carried `bodyLines` along for the ride, an internal accumulator
 * silently surviving into every returned `DiffHunk`. `collapseForK3()`
 * only ever overwrote `body`/`collapsed`, never touching this stray
 * field, so a "collapsed" hunk's `body` looked correctly tiny to any code
 * checking that field directly (every test did, until now) while
 * `JSON.stringify()` — what actually crosses the wire — still serialized
 * the full uncollapsed `bodyLines` array underneath it. K3's whole
 * point (bounding the real response size) was silently defeated for
 * every large diff. Fixed by building each hunk as its own explicit
 * object, with the accumulator kept in a separate local array that never
 * touches the returned shape.
 */
export function parseHunks(fileDiff: string): DiffHunk[] {
  const lines = fileDiff.split("\n");
  const hunks: DiffHunk[] = [];
  let currentMeta: Omit<DiffHunk, "body"> | null = null;
  let currentLines: string[] = [];
  const flush = () => {
    if (currentMeta) hunks.push({ ...currentMeta, body: currentLines.join("\n") });
  };
  for (const line of lines) {
    const m = HUNK_HEADER_RE.exec(line);
    if (m) {
      flush();
      const [, oldStart, oldLines, newStart, newLines, ctx] = m;
      currentMeta = {
        header: line,
        functionContext: ctx && ctx.trim().length > 0 ? ctx.trim() : null,
        oldStart: Number(oldStart),
        oldLines: oldLines !== undefined ? Number(oldLines) : 1,
        newStart: Number(newStart),
        newLines: newLines !== undefined ? Number(newLines) : 1,
        collapsed: false,
      };
      currentLines = [];
    } else if (currentMeta) {
      currentLines.push(line);
    }
  }
  flush();
  return hunks;
}

/**
 * Splits a full `git diff` patch into per-file raw chunks, in file order.
 * Deliberately doesn't parse the path back out of the `diff --git <a> <b>`
 * header line — this machine's git config uses non-default diff prefixes
 * (`c/`/`w/` instead of `a/`/`b/`, real finding while testing this against
 * this repo's own git config), so any prefix-stripping regex is fragile.
 * `git diff` emits file blocks in the same order for identical arguments
 * whether asked for `--numstat` or the full patch, so the caller zips
 * these blocks positionally against numstat's (authoritative) path list
 * instead.
 */
export function splitByFileBlocks(patch: string): string[] {
  return patch.split(/^diff --git .*$/m).slice(1);
}

export function collapseForK3(hunks: DiffHunk[]): DiffHunk[] {
  return hunks.map((h) => {
    const bodyLines = h.body.split("\n");
    if (bodyLines.length <= HUNK_PREVIEW_LINES) return h;
    return {
      ...h,
      body: bodyLines.slice(0, HUNK_PREVIEW_LINES).join("\n"),
      collapsed: true,
    };
  });
}

export type NumstatEntry = Omit<SessionDiffFile, "hunks">;

export function parseNumstat(numstat: string): NumstatEntry[] {
  const files: NumstatEntry[] = [];
  for (const line of numstat.split("\n")) {
    if (!line.trim()) continue;
    const [add, del, ...pathParts] = line.split("\t");
    const path = pathParts.join("\t");
    const binary = add === "-" || del === "-";
    files.push({ path, additions: binary ? 0 : Number(add), deletions: binary ? 0 : Number(del), binary });
  }
  return files;
}
