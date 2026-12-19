import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { createPortal } from "preact/compat";
import type { GitGraphReport } from "@ancientvoid/contracts";
import { useGitGraphFrame } from "../application/frame-context.ts";
import { Button, Sheet } from "../../../shared/ui/index.ts";
import { GIT_LANE_COLORS, layoutGitGraph } from "../domain/layout.ts";
import { CheckpointDetails } from "./CheckpointDetails.tsx";
import { TrailBand, TrailStatus } from "./TrailBand.tsx";
import { GraphRow } from "./GraphRow.tsx";
import { placeTimelines, trailBands, type TrailBandModel } from "../domain/trail-model.ts";
import { useEntireTrails } from "./use-entire-trails.ts";
import { tGitGraph } from "../i18n.ts";

const LANE_W = 14;
/** Ab dieser Flächenbreite steht die Trail-Spalte neben dem Graphen, darunter im Blatt. */
const TRAIL_COLUMN_MIN_PANE = 700;

/** Die Fläche zählt, nicht das Fenster (Kacheln). Handy-Querformat (≤ 520 px hoch, BUG-0053) behält das Blatt. */
function useTrailColumn() {
  const ref = useRef<HTMLDivElement>(null);
  const [column, setColumn] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const tall = matchMedia("(min-height: 521px)");
    const apply = () => setColumn(tall.matches && el.clientWidth >= TRAIL_COLUMN_MIN_PANE);
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(el);
    tall.addEventListener("change", apply);
    return () => {
      observer.disconnect();
      tall.removeEventListener("change", apply);
    };
  }, []);
  return { ref, column };
}

/**
 * ADR-0071: farbige Branch-Linien, Merge-/Fork-Punkte; Datei-Klick → Projekt-Explorer.
 * BUG-0190: durchgehende Spuren, lesbare Worktree-Labels, Farb-Legende.
 * ADR-0132 (EPIC-P91 T91.9/T91.11): Checkpoint-Abzeichen und Entire-Trails daneben.
 */
export function GitGraphPane({
  target,
  hostId = null,
  sessionId,
  onOpenPath,
}: {
  target: string;
  hostId?: string | null;
  /** Projekt-Target (früher globale Git-Struktur-Ebene): null — Dateiklicks haben dann keinen Session-Explorer. */
  sessionId: string | null;
  /** P101 T101.12: injiziert von Session (kein Feature→files-Import). */
  onOpenPath?: (path: string, sha: string) => void;
}) {
  const gitGraphFrame = useGitGraphFrame();
  const api = useMemo(() => gitGraphFrame.apiFor(hostId), [hostId]);
  const [report, setReport] = useState<GitGraphReport | null>(null);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [trailSheet, setTrailSheet] = useState(false);
  const [checkpoint, setCheckpoint] = useState<{ id: string; sha: string } | null>(null);
  // ADR-0132: getrennt vom Graphen geladen — der Graph wartet nie auf Entire.
  const entire = useEntireTrails(api, target, hostId);
  const { ref: paneRef, column } = useTrailColumn();

  useEffect(() => {
    let alive = true;
    setReport(null);
    setError("");
    setTrailSheet(false);
    setCheckpoint(null);
    api
      .gitGraph(target)
      .then((r) => {
        if (alive) setReport(r);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      alive = false;
    };
  }, [api, target]);

  const { rows, laneCount } = useMemo(() => (report ? layoutGitGraph(report.commits) : { rows: [], laneCount: 1 }), [report]);
  const bySha = useMemo(() => new Map((report?.commits ?? []).map((c) => [c.sha, c])), [report]);
  const rowOf = useMemo(() => new Map(rows.map((row, index) => [row.commit.sha, index])), [rows]);
  const bands = useMemo(() => (entire.status === "ready" ? trailBands(entire.report.trails, report?.commits ?? []) : []), [entire, report]);
  const timelines = useMemo(
    () => placeTimelines(bands, entire.status === "ready" ? entire.timelines : new Map(), report?.commits ?? []),
    [bands, entire, report],
  );

  const openInExplorer = (path: string, sha: string) => {
    if (!sessionId) return;
    gitGraphFrame.openFiles();
    onOpenPath?.(path, sha);
  };

  const graphW = Math.max(48, laneCount * LANE_W + 16);
  const laneColor = (index: number) => GIT_LANE_COLORS[rows[index]!.lane % GIT_LANE_COLORS.length]!;
  // Erst mit dem Graphen steht fest, welcher Eintrag eine Zeile hat.
  const graphSettled = report !== null || error !== "";
  const showColumn = column && bands.length > 0;
  const openCheckpoint = (id: string, sha: string) => setCheckpoint({ id, sha });
  const checkpointCommit = checkpoint ? bySha.get(checkpoint.sha) : undefined;

  const renderBand = (band: TrailBandModel, inSheet: boolean) => {
    const items = timelines.byBand.get(band.key) ?? [];
    const tip = band.tipSha === null ? undefined : rowOf.get(band.tipSha);
    return (
      <TrailBand
        key={band.key}
        band={band}
        color={tip === undefined ? null : laneColor(tip)}
        load={entire.status === "ready" ? entire.timelines.get(band.key) : undefined}
        unplaced={items.filter((item) => !item.commit)}
        {...(inSheet
          ? {
              placed: items
                .flatMap((item) => (item.commit ? [{ item, row: rowOf.get(item.commit.sha)! }] : []))
                .sort((a, b) => a.row - b.row)
                .map(({ item, row }) => ({ item, color: laneColor(row) })),
              onCheckpoint: openCheckpoint,
            }
          : {})}
      />
    );
  };

  return (
    <div ref={paneRef} class="git-graph-pane" data-testid="git-graph-pane">
      {report?.truncated && (
        <div class="graph-banner">
          {tGitGraph("git-graph.history_capped")} {report.maxCommits} {tGitGraph("git-graph.commits_missing")}
        </div>
      )}
      <div class="trail-top">
        {report && !report.error && (
          <p class="git-graph-legend dim" data-testid="git-graph-legend">
            {tGitGraph("git-graph.lanes_note")}
          </p>
        )}
        {graphSettled && column && (
          // Kopf der Spalte, neben der Legende: Stand und die Bänder ohne Zeile — der Graph rutscht nicht weg.
          <aside class="trail-overview" data-testid="trail-overview" aria-label={tGitGraph("git-graph.trails")}>
            <TrailStatus view={entire} />
            {bands.filter((band) => band.tipSha === null).map((band) => renderBand(band, false))}
          </aside>
        )}
        {graphSettled && !column && (
          <div class="trail-bar" data-testid="trail-bar">
            {bands.length > 0 && (
              <Button size="sm" data-testid="trail-open" aria-haspopup="dialog" onClick={() => setTrailSheet(true)}>
                {tGitGraph("git-graph.trails")} ({bands.length})
              </Button>
            )}
            <TrailStatus view={entire} />
          </div>
        )}
      </div>
      {error && <div class="files-error">{tGitGraph("git-graph.gitgraph_not_loadable")} {error}</div>}
      {report?.error && (
        <div class="ui-empty git-graph-norepo" data-testid="git-graph-error">
          <strong>{report.error}</strong>
          {report.error.startsWith("Kein Git") && <p class="dim">{tGitGraph("git-graph.no_repo_hint")}</p>}
        </div>
      )}
      {!report && !error && <div class="ui-empty">{tGitGraph("git-graph.gitgraph_loading")}</div>}
      {report && !report.error && (
        <ul class="git-graph-list" role="list">
          {rows.map((row, rowIndex) => (
            <GraphRow
              key={row.commit.sha}
              row={row}
              graphW={graphW}
              bySha={bySha}
              isHead={report.head === row.commit.sha}
              open={expanded === row.commit.sha}
              onToggle={() => setExpanded(expanded === row.commit.sha ? null : row.commit.sha)}
              entries={timelines.bySha.get(row.commit.sha) ?? []}
              color={laneColor(rowIndex)}
              bands={showColumn ? bands.filter((band) => band.tipSha === row.commit.sha) : null}
              renderBand={renderBand}
              onCheckpoint={openCheckpoint}
              onOpenFile={openInExplorer}
            />
          ))}
        </ul>
      )}
      {trailSheet &&
        !column &&
        createPortal(
          <Sheet open onClose={() => setTrailSheet(false)} label={tGitGraph("git-graph.trails")} testid="trail-sheet" class="trail-sheet">
            <div class="trail-sheet-head">
              <h3>{tGitGraph("git-graph.trails")}</h3>
              <button type="button" class="tool-pane-close" aria-label={t("common.close")} title={t("common.close")} onClick={() => setTrailSheet(false)}>
                ×
              </button>
            </div>
            <TrailStatus view={entire} />
            {bands.map((band) => renderBand(band, true))}
          </Sheet>,
          document.body,
        )}
      {checkpoint &&
        checkpointCommit &&
        createPortal(
          <Sheet open onClose={() => setCheckpoint(null)} label={tGitGraph("git-graph.checkpoint")} variant={column ? "modal" : "sheet"} testid="checkpoint-details" class="trail-sheet">
            <CheckpointDetails
              api={api}
              target={target}
              hostId={hostId}
              id={checkpoint.id}
              commit={checkpointCommit}
              onClose={() => setCheckpoint(null)}
              onOpenFile={
                sessionId
                  ? (path) => {
                      setCheckpoint(null);
                      setTrailSheet(false);
                      openInExplorer(path, checkpointCommit.sha);
                    }
                  : null
              }
            />
          </Sheet>,
          document.body,
        )}
    </div>
  );
}
