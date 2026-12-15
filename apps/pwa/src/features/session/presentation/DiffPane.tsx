import { t } from "../../../shared/i18n/index.ts";
import { fmtDateTime, fmtTime, fmtNumber } from "../../../shared/i18n/format.ts";
import { useMemo, useState } from "preact/hooks";
import { type SessionDiffResult, type SessionDiffFile, type DiffCommit, type DiffHunk } from "../domain/diff-dto.ts";
import { HunkCard } from "./DiffHunkCard.tsx";
import type { ReviewHooks } from "./diff-review-types.ts";
import { oversizeNote } from "./oversize-note.ts";
import { Button, EmptyState } from "../../../shared/ui/index.ts";
import { tSession } from "../i18n.ts";
/**
 * T1.6-5 → T2.3 (EPIC-P2 §4): per-file hunk cards, replacing the raw
 * concatenated-patch view. Each hunk shows git's own real function-context
 * anchor (T2.2) and, once collapsed under K3, a tap-to-expand button that
 * fetches the full hunk via GET /api/sessions/:id/diff/hunk.
 */
/** The anchor of a file's hunks — the list on the left jumps to it. */
const fileAnchor = (index: number) => `diff-file-${index}`;

function CommitHeading({ commit }: { commit: DiffCommit }) {
  return (
    <div class="diff-commit-heading">
      <span class="mono diff-commit-sha">{commit.shortSha}</span>
      <span class="diff-commit-subject">{commit.subject}</span>
      <span class="dim diff-commit-meta">
        {commit.author} · {fmtDateTime(commit.date)}
      </span>
      {commit.oversize && <div class="diff-oversize">{oversizeNote(commit.oversize)}</div>}
    </div>
  );
}

export function DiffPane({
  diff,
  sessionId,
  review,
}: {
  diff: SessionDiffResult | null;
  sessionId: string;
  /** EPIC-P36: optionale Review-Hooks — ohne sie rendert DiffPane wie vorher. */
  review?: ReviewHooks;
}) {
  if (diff === null) return <EmptyState text={t("common.loading")} />;
  if (diff.error) return <EmptyState text={diff.error} />;
  // AC-P2-1: ein Abschnitt pro Commit (ältester zuerst), danach der
  // uncommittete Rest. `diff.files` trägt seit der Umstellung nur noch
  // den uncommitteten Teil — die Sprungliste links ist die Union aus
  // beiden, dedupliziert pro Pfad (eine Datei kann in einem Commit UND
  // uncommittet geändert sein).
  const commits = diff.commits ?? [];
  const union: SessionDiffFile[] = [];
  const seen = new Set<string>();
  for (const f of [...commits.flatMap((c) => c.files), ...diff.files]) {
    if (seen.has(f.path)) continue;
    seen.add(f.path);
    union.push(f);
  }
  const preexisting = new Set(diff.baseline?.dirtyAtStart ?? []);
  const maxChange = Math.max(1, ...union.map((f) => (f.binary ? 0 : f.additions + f.deletions)));
  const anchorOf = new Map(union.map((f, i) => [f.path, i]));
  const groups = (files: SessionDiffFile[], commit?: string) =>
    files.map((f) => {
      const i = anchorOf.get(f.path) ?? 0;
      return f.binary || f.hunks.length === 0 ? null : (
        <div key={f.path} class="diff-file-group" id={fileAnchor(i)}>
          <div class="diff-file-heading mono">
            {f.path}
            {preexisting.has(f.path) && <span class="diff-preexisting" title={tSession("session.changed_before_start")}>{tSession("session.changed_before_start_short")}</span>}
            {review && review.noteCount(f.path) > 0 && <span class="review-note-badge">{review.noteCount(f.path)}</span>}
          </div>
          {f.hunks.map((h, j) => (
            <HunkCard key={`${f.path}:${j}`} sessionId={sessionId} path={f.path} hunk={h} index={j} commit={commit} review={review} />
          ))}
        </div>
      );
    });
  // EPIC-P20 T20.1: from 1280 px the file list sits beside the code (CSS), a click jumps to
  // the file. The phone keeps the stacked list; the rows only gain a jump there.
  const jump = (index: number) => {
    const root = document.querySelector(".tail-scroll");
    root?.querySelector(`[id="${fileAnchor(index)}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <div class="diff-pane">
      {diff.baseline && diff.baseline.dirtyAtStart.length > 0 && (
        <div class="workplace-warn" role="note">
          {tSession("session.project_direct_colon")} {diff.baseline.dirtyAtStart.length}{diff.baseline.dirtyTruncated ? "+" : ""} {tSession("session.files_prechanged")}
        </div>
      )}
      <div class="diff-files">
        {union.map((f, i) => (
          <div
            key={f.path}
            class="diff-file-row"
            role="button"
            tabIndex={0}
            onClick={() => jump(i)}
            onKeyDown={(ev) => {
              if (ev.key === "Enter" || ev.key === " ") {
                ev.preventDefault();
                jump(i);
              }
            }}
          >
            <span class="mono">{f.path}</span>
            {f.binary ? (
              <span class="dim">{tSession("session.binary")}</span>
            ) : (
              <span class="diff-file-counts">
                <span class="diff-add-count">+{f.additions}</span> <span class="diff-del-count">-{f.deletions}</span>
                {/* EPIC-P43 T43.5: Plus/Minus als Balken, Länge relativ zur größten Datei. */}
                <span class="diff-bar" aria-hidden="true" style={{ width: `${Math.max(4, Math.round(((f.additions + f.deletions) / maxChange) * 56))}px` }}>
                  <span class="add" style={{ flexGrow: f.additions }} />
                  <span class="del" style={{ flexGrow: f.deletions }} />
                </span>
              </span>
            )}
          </div>
        ))}
      </div>
      <div class="diff-main">
        <div class="diff-legend" aria-hidden="true">
          <span class="wd-add">
            <span class="wd-mark">+</span>{t("common.new")}
          </span>
          <span class="wd-del">
            <span class="wd-mark">−</span>{tSession("session.removed")}
          </span>
          <span class="diff-legend-hint">{tSession("session.marked_only_real_changes")}</span>
        </div>
        {diff.truncated && (
          <div class="dim" style="margin: 8px 0">
            {tSession("session.big_hunks_trimmed")}
          </div>
        )}
        {diff.commitsTruncated && (
          <div class="dim" style="margin: 8px 0">
            {tSession("session.more_than_200_commits")} {diff.baseRef} {tSession("session.only_recent_grouped")}
          </div>
        )}
        {commits.map((c) => (
          <section key={c.sha} class="diff-commit-section">
            <CommitHeading commit={c} />
            {groups(c.files, c.sha)}
          </section>
        ))}
        {commits.length > 0 && diff.files.length > 0 && (
          <div class="diff-section-heading">{tSession("session.uncommitted_changes")}</div>
        )}
        {groups(diff.files)}
      </div>
    </div>
  );
}
