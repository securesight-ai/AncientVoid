import { formatTimestamp } from "@ancientvoid/contracts";
import { loopLiveText, type LoopLiveMark, type LoopView } from "../domain/loop-view.ts";
import { tLoops, tLoopsDynamic } from "../i18n.ts";

/** Zustandssprache (EPIC-P43 §4.1): das Zeichen je Loop-Zustand — Atmen bei Arbeit, Ruf bei „du bist dran“. */
const MARK_MOTION: Record<LoopLiveMark, string> = { working: "mv-breathe", approval: "mv-call", error: "mv-shake", done: "mv-snap", quiet: "" };

/**
 * BUG-0347: was der Loop gerade tut — Zeichen, Überschrift, Grund, verstrichene Zeit. Die Zeile steht
 * immer da, solange der Loop lebt: ein stiller Agent ist sonst von „es läuft nichts“ nicht zu unterscheiden.
 */
export function LoopLive({ view, paused, now }: { view: LoopView; paused: boolean; now: number }) {
  const live = view.live;
  const text = loopLiveText(view, paused, now);
  if (!live || !text) return null;
  const motion = MARK_MOTION[text.mark];
  const markClass = motion ? `status-mark ${motion}` : "status-mark";
  const since = Date.parse(live.since);
  const beat = Date.parse(live.beat);
  const showPr = live.prUrl !== null && ["ci", "merge", "waiting", "blocked", "done"].includes(live.state);
  return (
    <div class="loop-live" data-testid="loop-live" data-state={paused && view.hold === null ? "paused" : live.state}>
      <span class={`status status-${text.mark}`} aria-hidden="true">
        <span key={text.mark} class={markClass} />
      </span>
      <div class="loop-live-body">
        <div class="loop-live-title">
          <span class="loop-live-text" role="status">
            {tLoopsDynamic(text.title.key, text.title.params)}
          </span>
          {text.elapsed && Number.isFinite(since) && (
            <time class="loop-live-elapsed" dateTime={live.since}>
              {formatTimestamp(now - since)}
            </time>
          )}
        </div>
        {text.detail && <div class="loop-live-detail">{tLoopsDynamic(text.detail.key, text.detail.params)}</div>}
        {text.stale && Number.isFinite(beat) && (
          <div class="loop-live-stale" role="status">
            {tLoops("loops.live_stale", { dur: formatTimestamp(now - beat) })}
          </div>
        )}
        {showPr && (
          <a class="loop-live-pr" href={live.prUrl!} target="_blank" rel="noopener noreferrer">
            {tLoops("loops.live_pr")}
          </a>
        )}
      </div>
    </div>
  );
}
