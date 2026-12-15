import type { ComponentChildren } from "preact";
import type { GitGraphCommit } from "@ancientvoid/contracts";
import { GIT_LANE_COLORS, groupGitRefs, mergeSources, type GitGraphRow } from "../domain/layout.ts";
import type { PlacedTimelines, TrailBandModel } from "../domain/trail-model.ts";
import { CheckpointBadges, TrailEntry } from "./TrailBand.tsx";
import { tGitGraph } from "../i18n.ts";

const ROW_H = 44;
const LANE_W = 14;
const DOT_R = 5;
const FILE_ROW_H = 22;
/** Git-Fachbegriff, nicht übersetzt. */
const HEAD_LABEL = "HEAD";

interface Props {
  row: GitGraphRow;
  graphW: number;
  bySha: ReadonlyMap<string, GitGraphCommit>;
  isHead: boolean;
  open: boolean;
  onToggle: () => void;
  entries: NonNullable<ReturnType<PlacedTimelines["bySha"]["get"]>>;
  color: string;
  /** Bänder dieser Zeile; null = keine Trail-Spalte. */
  bands: TrailBandModel[] | null;
  renderBand: (band: TrailBandModel, inSheet: boolean) => ComponentChildren;
  onCheckpoint: (id: string, sha: string) => void;
  onOpenFile: (path: string, sha: string) => void;
}

/** Eine Commit-Zeile mit Spuren, Labels, Dateien und Trail-Zelle. */
export function GraphRow({ row, graphW, bySha, isHead, open, onToggle, entries, color, bands, renderBand, onCheckpoint, onOpenFile }: Props) {
  const lineColor = GIT_LANE_COLORS[row.lane % GIT_LANE_COLORS.length];
  const filesH = open ? Math.max(1, row.commit.files.length) * FILE_ROW_H + (row.commit.filesTruncated ? FILE_ROW_H : 0) + 12 : 0;
  const svgH = ROW_H + filesH;
  const dotY = ROW_H / 2;
  const chips = groupGitRefs(row.commit.refs);
  const sources = row.merge ? mergeSources(row.commit, bySha) : [];
  // Mehrere Branches an einer Zeile: dann nennt jeder Eintrag seinen.
  const mixed = new Set(entries.map((item) => item.bandKey)).size > 1;
  return (
    <li class={`git-graph-row${row.merge ? " merge" : ""}`} data-sha={row.commit.sha}>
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
            stroke={lineColor}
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
            fill={lineColor}
            stroke={isHead ? "var(--fg)" : "var(--bg)"}
            stroke-width={isHead ? 3 : 2}
          />
        </svg>
      </div>
      <div class="git-graph-body">
        <button type="button" class="git-graph-commit" onClick={onToggle}>
          <code class="git-graph-sha">{row.commit.shortSha}</code>
          {isHead && <span class="git-graph-head" title={tGitGraph("git-graph.head_title")}>{HEAD_LABEL}</span>}
          {chips.length > 0 && (
            <span class="git-graph-refs">
              {chips.map((c) => (
                <span
                  class={`git-graph-ref${c.remoteOnly ? " remote" : ""}${c.session ? " session" : ""}`}
                  key={c.label}
                  title={c.title}
                  style={{ "--lane": lineColor } as never}
                >
                  {c.label}
                  {c.withRemote && <span class="git-graph-sync" aria-label={tGitGraph("git-graph.remote_in_sync")}> ⇄</span>}
                </span>
              ))}
            </span>
          )}
          <span class="git-graph-subject">{row.commit.subject}</span>
          <span class="dim git-graph-meta">{row.commit.author} · {new Date(row.commit.date).toLocaleString("de-DE")}</span>
        </button>
        {row.commit.checkpoints && <CheckpointBadges ids={row.commit.checkpoints} onOpen={(id) => onCheckpoint(id, row.commit.sha)} />}
        {sources.length > 0 && (
          <p class="git-graph-merge dim" data-testid="git-graph-merge">
            {tGitGraph("git-graph.merge_from")}{" "}
            {sources.map((m, i) => (
              <span key={m.shortSha}>
                {i > 0 && ", "}
                <strong>{m.name ?? m.shortSha}</strong>
                {m.name && <code class="git-graph-sha"> {m.shortSha}</code>}
                {m.outside && ` ${tGitGraph("git-graph.merge_outside")}`}
              </span>
            ))}
            {" "}{tGitGraph("git-graph.merge_into")}
          </p>
        )}
        {open && (
          <ul class="git-graph-files" data-testid="git-graph-files">
            {row.commit.files.map((f) => (
              <li key={f.path}>
                <button type="button" class="link-btn" onClick={() => onOpenFile(f.path, row.commit.sha)}>
                  <span class="git-graph-status">{f.status}</span> {f.path}
                </button>
              </li>
            ))}
            {row.commit.files.length === 0 && <li class="dim">{tGitGraph("git-graph.no_file_changes")}</li>}
            {row.commit.filesTruncated && <li class="dim">{tGitGraph("git-graph.more_files_capped")}</li>}
          </ul>
        )}
      </div>
      {bands && (
        <div class="trail-cell" data-testid="trail-cell">
          {/* Zuerst die Einträge: sie stehen oben an ihrer Commit-Zeile, das Band der Branch-Spitze folgt. */}
          {entries.length > 0 && (
            <ol class="trail-timeline">
              {entries.map((item, i) => (
                <TrailEntry key={`${item.bandKey}${i}`} item={item} color={color} showBranch={mixed} />
              ))}
            </ol>
          )}
          {bands.map((band) => renderBand(band, false))}
        </div>
      )}
    </li>
  );
}
