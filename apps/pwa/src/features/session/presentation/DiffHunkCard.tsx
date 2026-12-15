import { t } from "../../../shared/i18n/index.ts";
import { useMemo, useState } from "preact/hooks";
import { useSessionApi } from "../application/use-session-api.ts";
import { type DiffHunk } from "../domain/diff-dto.ts";
import { isOneSided, mapHunkLines, pairHunkLines, type MappedDiffLine } from "../domain/diff-lines.ts";
import { wordDiff, wordMarksFor, type WordSeg } from "../domain/word-diff.ts";
import { Button } from "../../../shared/ui/index.ts";
import type { ReviewHooks } from "./diff-review-types.ts";
import { tSession } from "../i18n.ts";

/**
 * Segmente einer wortweise markierten Zeile: das `+`/`−` sitzt am geaenderten Segment,
 * nicht an der ganzen Zeile. aria-label macht die Aenderungsart ohne Farbe lesbar.
 */
function Segs({ segs }: { segs: WordSeg[] }) {
  return (
    <>
      {segs.map((seg, k) =>
        seg.t === "eq" ? (
          <span key={k}>{seg.s}</span>
        ) : (
          <span
            key={k}
            class={seg.t === "add" ? "wd-add" : "wd-del"}
            aria-label={seg.t === "add" ? tSession("session.added_label", { "s": seg.s.trim() }) : tSession("session.removed_label", { "s": seg.s.trim() })}
          >
            <span class="wd-mark" aria-hidden="true">
              {seg.t === "add" ? "+" : "−"}
            </span>
            {seg.s}
          </span>
        ),
      )}
    </>
  );
}

export function HunkCard({
  sessionId,
  path,
  hunk,
  index,
  commit,
  review,
}: {
  sessionId: string;
  path: string;
  hunk: DiffHunk;
  index: number;
  /** AC-P2-1: Hunk gehört zu diesem Commit-Abschnitt — Expand lädt ihn
   * gegen sha^..sha statt gegen das Arbeitsverzeichnis. */
  commit?: string;
  review?: ReviewHooks;
}) {
  const api = useSessionApi();
  const [expanded, setExpanded] = useState<DiffHunk | null>(null);
  const [loading, setLoading] = useState(false);
  const active = expanded ?? hunk;
  const rows = useMemo(() => pairHunkLines(active.body), [active.body]);
  const oneSided = useMemo(() => isOneSided(rows), [rows]);
  const mapped = useMemo(() => mapHunkLines(active), [active]);
  // Kleine Aenderungen (eine Zahl, ein Wort) werden wortweise markiert statt zwei ganze
  // Zeilen rot/gruen — wo die Paartechnik nichts erklaert, bleibt die Zeilendarstellung.
  const marks = useMemo(() => wordMarksFor(mapped), [mapped]);

  const onExpand = async () => {
    setLoading(true);
    try {
      const res = await api.sessionDiffHunk(sessionId, path, commit);
      const full = res.hunks[index];
      if (full) setExpanded(full);
    } catch {
      // stays collapsed — a failed expand is a no-op, not a crash
    } finally {
      setLoading(false);
    }
  };

  const isPicked = (line: MappedDiffLine): boolean => {
    if (!review?.picked || review.picked.path !== path || review.picked.commit !== commit) return false;
    const n = review.picked.side === "old" ? line.oldLine : line.newLine;
    return n !== null && n >= review.picked.start && n <= review.picked.end;
  };

  return (
    <div class={`hunk-card${oneSided ? " one-sided" : ""}`}>
      <div class="hunk-card-header mono">
        <span class="hunk-range">
          -{hunk.oldStart},{hunk.oldLines} +{hunk.newStart},{hunk.newLines}
        </span>
        <span class="hunk-fn">{active.functionContext ?? "—"}</span>
        {active.collapsed && (
          <Button  aria-busy={loading} onClick={onExpand} disabled={loading} class={loading ? "hunk-expand-btn busy" : "hunk-expand-btn"}>
            {loading ? t("common.loading_dots") : tSession("session.whole_hunk")}
          </Button>
        )}
      </div>
      <div class="hunk-body-unified mono">
        {mapped.map((line, i) => {
          const cls = line.type === "add" ? "diff-line-add" : line.type === "del" ? "diff-line-del" : "diff-line-ctx";
          const picked = isPicked(line);
          const clickable = review?.pickEnabled && review.onLinePick;
          return (
            <div
              key={i}
              class={`${cls}${marks[i] ? " wd-line" : ""}${picked ? " review-picked" : ""}${clickable ? " review-pickable" : ""}`}
              onClick={
                clickable
                  ? () => {
                      const side = review.picked?.side ?? "new";
                      const n = side === "old" ? line.oldLine : line.newLine;
                      if (n !== null) review.onLinePick!({ path, commit, side, line: n, text: line.text });
                    }
                  : undefined
              }
            >
              <span class="wd-gutter">{line.type === "add" ? "+" : line.type === "del" ? "-" : " "}</span>
              {marks[i] ? <Segs segs={marks[i]!} /> : line.text}
            </div>
          );
        })}
      </div>
      <div class="hunk-body-split mono">
        {rows.map((row, i) => {
          // Spaltenansicht (ab Rechnerbreite) bekommt dieselbe Feinmarkierung.
          const pair = row.left.type === "del" && row.right.type === "add" ? wordDiff(row.left.text, row.right.text) : null;
          return (
            <div class="hunk-split-row" key={i}>
              <span class={`hunk-split-cell ${row.left.type}${pair ? " wd-line" : ""}`}>
                {pair ? <Segs segs={pair.left} /> : row.left.text}
              </span>
              <span class={`hunk-split-cell ${row.right.type}${pair ? " wd-line" : ""}`}>
                {pair ? <Segs segs={pair.right} /> : row.right.text}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
