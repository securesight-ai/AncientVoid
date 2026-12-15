import type { EntireGate } from "@ancientvoid/contracts";
import { fmtDateTime } from "../../../shared/i18n/format.ts";
import { Button } from "../../../shared/ui/index.ts";
import { isDarkTrail, safeLink, type TimelineLoad, type TrailBandModel, type TrailEntryModel } from "../domain/trail-model.ts";
import type { EntireView } from "../application/entire.ts";
import { tGitGraph } from "../i18n.ts";

/**
 * ADR-0132 / EPIC-P91 T91.11: Trail-Band und Timeline. Nur lesen — hier gibt es
 * keine Aktion, die bei Entire schreibt. Alle Entire-Texte sind fremde Daten und
 * werden ausschließlich als Text gerendert.
 */

/** Fremde Zeitangabe: was sich nicht lesen lässt, bleibt wörtlich stehen. */
export function formatAt(at: string): string {
  return Number.isNaN(Date.parse(at)) ? at : fmtDateTime(at, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Laufzeitfarbe der Spur als Custom Property; ohne Zeile gilt die Rahmenfarbe aus dem CSS. */
const lane = (color: string | null): string | undefined => (color ? `--lane:${color}` : undefined);

/** Abzeichen je Commit-Trailer `Entire-Checkpoint:` — kommt aus Git, ohne Netz (AC-P91-7). */
export function CheckpointBadges({ ids, onOpen }: { ids: readonly string[]; onOpen: (id: string) => void }) {
  return (
    <span class="trail-checkpoints">
      {ids.map((id) => (
        <Button
          key={id}
          size="sm"
          class="trail-checkpoint"
          data-testid="checkpoint-badge"
          data-checkpoint={id}
          title={id}
          aria-label={`${tGitGraph("git-graph.checkpoint_open")} ${id}`}
          onClick={() => onOpen(id)}
        >
          {tGitGraph("git-graph.checkpoint")} <code>{id.slice(0, 12)}</code>
        </Button>
      ))}
    </span>
  );
}

export function TrailEntry({
  item,
  color,
  showBranch = false,
  showCommit = false,
  onCheckpoint,
}: {
  item: TrailEntryModel;
  color: string | null;
  showBranch?: boolean;
  /** Im Blatt steht der Eintrag nicht neben seiner Zeile: Commit nennen. */
  showCommit?: boolean;
  onCheckpoint?: (id: string, sha: string) => void;
}) {
  const e = item.entry;
  const commit = item.commit;
  const facts = [
    e.actor,
    e.at ? formatAt(e.at) : undefined,
    e.additions !== undefined || e.deletions !== undefined ? `+${e.additions ?? "?"} −${e.deletions ?? "?"}` : undefined,
    e.findings !== undefined ? `${tGitGraph("git-graph.trail_findings")} ${e.findings}` : undefined,
    e.approval ? `${tGitGraph("git-graph.trail_approval")} ${e.approval}` : undefined,
    e.agents?.join(", "),
    showBranch ? item.branch : undefined,
    // Ein Commit außerhalb des geladenen Verlaufs bleibt benannt.
    !commit && e.commitSha ? `Commit ${e.commitSha.slice(0, 7)}` : undefined,
  ].filter(Boolean);
  const head = [e.kind, e.title].filter(Boolean).join(" · ");
  return (
    <li class={`trail-entry${e.unreadable ? " unreadable" : ""}`} data-testid="trail-entry" data-sha={commit?.sha} data-branch={item.branch} style={lane(color)}>
      <span class="trail-entry-head" title={`${item.branch}: ${head}`}>
        {head}
      </span>
      {e.unreadable && <span class="trail-note warn">{tGitGraph("git-graph.trail_unreadable")}</span>}
      {facts.length > 0 && (
        <span class="trail-entry-facts dim" title={facts.join(" · ")}>
          {facts.join(" · ")}
        </span>
      )}
      {showCommit && commit && (
        <span class="trail-entry-commit">
          <code>{commit.shortSha}</code> {commit.subject}
        </span>
      )}
      {showCommit && commit?.checkpoints && onCheckpoint && <CheckpointBadges ids={commit.checkpoints} onOpen={(id) => onCheckpoint(id, commit.sha)} />}
    </li>
  );
}

function Gates({ gates }: { gates: readonly EntireGate[] | undefined }) {
  if (!gates) return <p class="trail-note dim">{tGitGraph("git-graph.trail_gates_none")}</p>;
  const findings = gates.reduce((n, g) => n + (g.findings ?? 0), 0);
  const approvals = gates.flatMap((g) => g.reviewers ?? []);
  return (
    <>
      <details class="trail-gates">
        <summary>
          {tGitGraph("git-graph.trail_gates")} {gates.length} · {tGitGraph("git-graph.trail_findings")} {findings}
        </summary>
        <ul>
          {gates.map((g, i) => (
            <li key={`${g.key}${i}`} class={g.outcome === "failed" ? "trail-gate failed" : "trail-gate"} data-testid="trail-gate">
              <strong>{g.key}</strong>{" "}
              {[g.type, g.status, g.outcome, g.blocking ? tGitGraph("git-graph.trail_blocking") : undefined, g.findings !== undefined ? `${tGitGraph("git-graph.trail_findings")} ${g.findings}` : undefined]
                .filter(Boolean)
                .join(" · ")}
              {g.rationale && <span class="trail-rationale dim">{g.rationale}</span>}
            </li>
          ))}
        </ul>
      </details>
      {approvals.length > 0 && (
        <p class="trail-approvals" data-testid="trail-approvals">
          {tGitGraph("git-graph.trail_approvals")} {approvals.map((r) => `${r.login}: ${r.state}`).join(", ")}
        </p>
      )}
    </>
  );
}

export function TrailBand({
  band,
  color,
  load,
  placed,
  unplaced,
  onCheckpoint,
}: {
  band: TrailBandModel;
  color: string | null;
  load: TimelineLoad | undefined;
  /** Nur im Blatt: Einträge mit Commit-Zeile in Graph-Reihenfolge (am PC stehen sie an der Zeile). */
  placed?: { item: TrailEntryModel; color: string }[];
  unplaced: TrailEntryModel[];
  onCheckpoint?: (id: string, sha: string) => void;
}) {
  const { trail, change } = band;
  const url = safeLink(change?.url) ?? safeLink(trail.url);
  const title = `#${trail.number} ${trail.title}`;
  return (
    <section class="trail-band" data-testid="trail-band" data-trail={trail.number} data-branch={change?.branch} aria-label={`Trail ${title}`} style={lane(color)}>
      <div class="trail-band-head">
        {url ? (
          <a class="trail-title" href={url} target="_blank" rel="noopener noreferrer">
            {title}
          </a>
        ) : (
          <strong class="trail-title">{title}</strong>
        )}
        {change && isDarkTrail(trail.title, change.branch) && (
          <span class="trail-dark" data-testid="trail-dark">
            {tGitGraph("git-graph.trail_dark")}
          </span>
        )}
      </div>
      <p class="trail-meta dim">
        {[
          change ? `${change.branch}${change.base ? ` → ${change.base}` : ""}` : undefined,
          `${tGitGraph("git-graph.trail_status")} ${trail.status}`,
          change && change.status !== trail.status ? `${tGitGraph("git-graph.trail_branch_status")} ${change.status}` : undefined,
          trail.phase,
          change?.readyForReview ? tGitGraph("git-graph.trail_ready") : undefined,
          change?.mergeable === undefined ? undefined : change.mergeable ? tGitGraph("git-graph.trail_mergeable") : tGitGraph("git-graph.trail_not_mergeable"),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {trail.intent && <p class="trail-intent">{trail.intent}</p>}
      {trail.incomplete && (
        <p class="trail-note warn">
          {tGitGraph("git-graph.trail_incomplete")} {trail.incomplete}
        </p>
      )}
      {!change && !trail.incomplete && <p class="trail-note dim">{tGitGraph("git-graph.trail_no_branch")}</p>}
      {change && !band.tipSha && <p class="trail-note dim">{tGitGraph("git-graph.trail_branch_missing")}</p>}
      {change && <Gates gates={change.gates} />}
      {load?.state === "loading" && <p class="trail-note dim">{tGitGraph("git-graph.timeline_loading")}</p>}
      {load?.state === "failed" && (
        <p class="trail-note warn" data-testid="timeline-failed">
          {load.message}
        </p>
      )}
      {load?.state === "ready" && (
        <>
          {load.timeline.incomplete && <p class="trail-note warn">{tGitGraph("git-graph.timeline_incomplete")}</p>}
          {load.timeline.truncated && <p class="trail-note warn">{tGitGraph("git-graph.timeline_truncated")}</p>}
          {load.timeline.entries.length === 0 && <p class="trail-note dim">{tGitGraph("git-graph.timeline_empty")}</p>}
        </>
      )}
      {placed && placed.length > 0 && (
        <ol class="trail-timeline">
          {placed.map(({ item, color: entryColor }, i) => (
            <TrailEntry key={i} item={item} color={entryColor} showCommit onCheckpoint={onCheckpoint} />
          ))}
        </ol>
      )}
      {unplaced.length > 0 && (
        <>
          <p class="trail-note">
            {tGitGraph("git-graph.timeline_unplaced")} ({unplaced.length})
          </p>
          <ol class="trail-timeline" data-testid="trail-unplaced">
            {unplaced.map((item, i) => (
              <TrailEntry key={i} item={item} color={null} />
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

/** Ein Satz zum Stand der Verbindung — auch „nicht verbunden“ ist ein Stand (AC-P91-8). */
export function TrailStatus({ view }: { view: EntireView }) {
  return (
    <p class={`trail-status${view.status === "unavailable" ? "" : " dim"}`} data-testid="entire-status" data-state={view.status} role="status">
      {view.status === "loading" && tGitGraph("git-graph.entire_loading")}
      {view.status === "unavailable" && view.message}
      {view.status === "ready" &&
        [
          view.report.trails.length === 0 ? tGitGraph("git-graph.entire_no_trails") : `${tGitGraph("git-graph.entire_trails")} ${view.report.trails.length}`,
          view.report.repo,
          `${tGitGraph("git-graph.entire_as_of")} ${formatAt(view.report.fetchedAt)}`,
          view.report.truncated ? tGitGraph("git-graph.entire_truncated") : undefined,
        ]
          .filter(Boolean)
          .join(" · ")}
    </p>
  );
}
