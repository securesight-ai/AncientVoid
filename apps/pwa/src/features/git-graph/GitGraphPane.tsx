import { t } from "../../shared/i18n/index.ts";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { createPortal } from "preact/compat";
import type { GitGraphReport } from "@ancientvoid/contracts";
import { hostApi } from "../../shared/api.ts";
import { openLayer } from "../../shared/layers.ts";
import { Button, Sheet } from "../../shared/ui/index.ts";
import { GIT_LANE_COLORS, groupGitRefs, layoutGitGraph, mergeSources } from "./layout.ts";
import { CheckpointDetails } from "./CheckpointDetails.tsx";
import { CheckpointBadges, TrailBand, TrailEntry, TrailStatus } from "./TrailBand.tsx";
import { placeTimelines, trailBands, type TrailBandModel } from "./trail-model.ts";
import { useEntireTrails } from "./useEntireTrails.ts";

const ROW_H = 44;
const LANE_W = 14;
const DOT_R = 5;
const FILE_ROW_H = 22;
/** Git-Fachbegriff, nicht übersetzt. */
const HEAD_LABEL = "HEAD";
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
  const api = useMemo(() => hostApi(hostId), [hostId]);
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
    openLayer("files");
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
          {t("git-graph.history_capped")} {report.maxCommits} {t("git-graph.commits_missing")}
        </div>
      )}
      <div class="trail-top">
        {report && !report.error && (
          <p class="git-graph-legend dim" data-testid="git-graph-legend">
            {t("git-graph.lanes_note")}
          </p>
        )}
        {graphSettled && column && (
          // Kopf der Spalte, neben der Legende: Stand und die Bänder ohne Zeile — der Graph rutscht nicht weg.
          <aside class="trail-overview" data-testid="trail-overview" aria-label={t("git-graph.trails")}>
            <TrailStatus view={entire} />
            {bands.filter((band) => band.tipSha === null).map((band) => renderBand(band, false))}
          </aside>
        )}
        {graphSettled && !column && (
          <div class="trail-bar" data-testid="trail-bar">
            {bands.length > 0 && (
              <Button size="sm" data-testid="trail-open" aria-haspopup="dialog" onClick={() => setTrailSheet(true)}>
                {t("git-graph.trails")} ({bands.length})
              </Button>
            )}
            <TrailStatus view={entire} />
          </div>
        )}
      </div>
      {error && <div class="files-error">{t("git-graph.gitgraph_not_loadable")} {error}</div>}
      {report?.error && (
        <div class="ui-empty git-graph-norepo" data-testid="git-graph-error">
          <strong>{report.error}</strong>
          {report.error.startsWith("Kein Git") && <p class="dim">{t("git-graph.no_repo_hint")}</p>}
        </div>
      )}
      {!report && !error && <div class="ui-empty">{t("git-graph.gitgraph_loading")}</div>}
      {report && !report.error && (
        <ul class="git-graph-list" role="list">
          {rows.map((row, rowIndex) => {
            const color = GIT_LANE_COLORS[row.lane % GIT_LANE_COLORS.length];
            const open = expanded === row.commit.sha;
            const filesH = open ? Math.max(1, row.commit.files.length) * FILE_ROW_H + (row.commit.filesTruncated ? FILE_ROW_H : 0) + 12 : 0;
            const svgH = ROW_H + filesH;
            const dotY = ROW_H / 2;
            const chips = groupGitRefs(row.commit.refs);
            const isHead = report?.head === row.commit.sha;
            const sources = row.merge ? mergeSources(row.commit, bySha) : [];
            const entries = timelines.bySha.get(row.commit.sha) ?? [];
            // Mehrere Branches an einer Zeile: dann nennt jeder Eintrag seinen.
            const mixed = new Set(entries.map((item) => item.bandKey)).size > 1;
            return (
              <li key={row.commit.sha} class={`git-graph-row${row.merge ? " merge" : ""}`} data-sha={row.commit.sha}>
                {/* Die Spuren reichen bis zum Zeilenende, auch wenn Text oder Trail-Spalte die Zeile höher machen. */}
                <div class="git-graph-rails" style={`width:${graphW}px;min-height:${svgH}px`}>
                  <svg width={graphW} height="100%" aria-hidden="true">
                    {row.active.map((lane) => (
                      <line
                        key={`a${lane}`}
                        x1={8 + lane * LANE_W}
                        y1={0}
                        x2={8 + lane * LANE_W}
                        y2="100%"
                        stroke={GIT_LANE_COLORS[lane % GIT_LANE_COLORS.length]}
                        stroke-width="2.5" stroke-linecap="round"
                      />
                    ))}
                    {/* Spur des Commits von oben bis zum Punkt */}
                    <line
                      x1={8 + row.lane * LANE_W}
                      y1={0}
                      x2={8 + row.lane * LANE_W}
                      y2={dotY}
                      stroke={color}
                      stroke-width="2.5" stroke-linecap="round"
                    />
                    {row.edges.map((e, ei) => {
                      const x1 = 8 + e.fromLane * LANE_W;
                      const x2 = 8 + e.toLane * LANE_W;
                      const c = GIT_LANE_COLORS[e.colorLane % GIT_LANE_COLORS.length];
                      if (x1 === x2) {
                        return <line key={ei} x1={x1} y1={dotY} x2={x2} y2="100%" stroke={c} stroke-width="2.5" stroke-linecap="round" />;
                      }
                      return (
                        <g key={ei}>
                          <path
                            d={`M ${x1} ${dotY} C ${x1} ${(dotY + svgH) / 2}, ${x2} ${(dotY + svgH) / 2}, ${x2} ${svgH}`}
                            fill="none"
                            stroke={c}
                            stroke-width="2.5" stroke-linecap="round"
                          />
                          <line x1={x2} y1={svgH} x2={x2} y2="100%" stroke={c} stroke-width="2.5" stroke-linecap="round" />
                        </g>
                      );
                    })}
                    <circle
                      cx={8 + row.lane * LANE_W}
                      cy={dotY}
                      r={row.merge ? DOT_R + 1.5 : DOT_R}
                      fill={color}
                      stroke={isHead ? "var(--fg)" : "var(--bg)"}
                      stroke-width={isHead ? 3 : 2}
                    />
                  </svg>
                </div>
                <div class="git-graph-body">
                  <button type="button" class="git-graph-commit" onClick={() => setExpanded(open ? null : row.commit.sha)}>
                    <code class="git-graph-sha">{row.commit.shortSha}</code>
                    {isHead && <span class="git-graph-head" title={t("git-graph.head_title")}>{HEAD_LABEL}</span>}
                    {chips.length > 0 && (
                      <span class="git-graph-refs">
                        {chips.map((c) => (
                          <span
                            class={`git-graph-ref${c.remoteOnly ? " remote" : ""}${c.session ? " session" : ""}`}
                            key={c.label}
                            title={c.title}
                            style={{ "--lane": color } as never}
                          >
                            {c.label}
                            {c.withRemote && <span class="git-graph-sync" aria-label={t("git-graph.remote_in_sync")}> ⇄</span>}
                          </span>
                        ))}
                      </span>
                    )}
                    <span class="git-graph-subject">{row.commit.subject}</span>
                    <span class="dim git-graph-meta">{row.commit.author} · {new Date(row.commit.date).toLocaleString("de-DE")}</span>
                  </button>
                  {row.commit.checkpoints && <CheckpointBadges ids={row.commit.checkpoints} onOpen={(id) => openCheckpoint(id, row.commit.sha)} />}
                  {sources.length > 0 && (
                    <p class="git-graph-merge dim" data-testid="git-graph-merge">
                      {t("git-graph.merge_from")}{" "}
                      {sources.map((m, i) => (
                        <span key={m.shortSha}>
                          {i > 0 && ", "}
                          <strong>{m.name ?? m.shortSha}</strong>
                          {m.name && <code class="git-graph-sha"> {m.shortSha}</code>}
                          {m.outside && ` ${t("git-graph.merge_outside")}`}
                        </span>
                      ))}
                      {" "}{t("git-graph.merge_into")}
                    </p>
                  )}
                  {open && (
                    <ul class="git-graph-files" data-testid="git-graph-files">
                      {row.commit.files.map((f) => (
                        <li key={f.path}>
                          <button type="button" class="link-btn" onClick={() => openInExplorer(f.path, row.commit.sha)}>
                            <span class="git-graph-status">{f.status}</span> {f.path}
                          </button>
                        </li>
                      ))}
                      {row.commit.files.length === 0 && <li class="dim">{t("git-graph.no_file_changes")}</li>}
                      {row.commit.filesTruncated && <li class="dim">{t("git-graph.more_files_capped")}</li>}
                    </ul>
                  )}
                </div>
                {showColumn && (
                  <div class="trail-cell" data-testid="trail-cell">
                    {/* Zuerst die Einträge: sie stehen oben an ihrer Commit-Zeile, das Band der Branch-Spitze folgt. */}
                    {entries.length > 0 && (
                      <ol class="trail-timeline">
                        {entries.map((item, i) => (
                          <TrailEntry key={`${item.bandKey}${i}`} item={item} color={laneColor(rowIndex)} showBranch={mixed} />
                        ))}
                      </ol>
                    )}
                    {bands.filter((band) => band.tipSha === row.commit.sha).map((band) => renderBand(band, false))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {trailSheet &&
        !column &&
        createPortal(
          <Sheet open onClose={() => setTrailSheet(false)} label={t("git-graph.trails")} testid="trail-sheet" class="trail-sheet">
            <div class="trail-sheet-head">
              <h3>{t("git-graph.trails")}</h3>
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
          <Sheet open onClose={() => setCheckpoint(null)} label={t("git-graph.checkpoint")} variant={column ? "modal" : "sheet"} testid="checkpoint-details" class="trail-sheet">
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
