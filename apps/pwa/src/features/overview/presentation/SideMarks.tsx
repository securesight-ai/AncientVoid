import { Fragment } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { SideStatus, SideStatusKind } from "@ancientvoid/contracts";
import { tOverview } from "../i18n.ts";
import { originOf, runName, runSpan, SIDE_NAMES_SHOWN, type RunSpan } from "../domain/side-runs.ts";

/**
 * EPIC-P100 T100.4 / ADR-0157: die Nebenstatus neben dem Hauptstatus — höchstens drei Marken (je Art eine),
 * nie eine je Story (PM100-3). Farbe, Form und Wort sagen dasselbe (P43): Raute = Background Task,
 * Dreieck = Sub-Agents, offenes Quadrat = Cron. Ersetzt „bereit“ nie.
 * EPIC-P123 T123.7 / ADR-0161: die Marke trägt ihre Herkunft (Kürzel H bzw. A, nicht nur Farbe); darunter
 * Name und Laufzeit der laufenden Arbeit sowie beendete Läufe mit Ergebnis und Dauer, bis ein neuer beginnt.
 */
const LABEL: Record<SideStatusKind, "overview.side_background" | "overview.side_subagents" | "overview.side_cron"> = {
  background: "overview.side_background",
  subagents: "overview.side_subagents",
  cron: "overview.side_cron",
};

const ORIGIN = {
  harness: { word: "overview.side_origin_harness", short: "overview.side_origin_harness_short" },
  agent: { word: "overview.side_origin_agent", short: "overview.side_origin_agent_short" },
  mixed: { word: "overview.side_origin_mixed", short: "overview.side_origin_mixed_short" },
} as const;

const SPAN = {
  seconds: "overview.side_for_seconds",
  minutes: "overview.side_for_minutes",
  hours: "overview.side_for_hours",
  days: "overview.side_for_days",
} as const;

const spanText = (span: RunSpan): string => tOverview(SPAN[span.unit], { n: span.n });

/** Takt der Laufzeit; ein Hintergrundlauf ohne Ereignis soll nicht bei einem alten Wert stehen bleiben. */
const RUN_TICK_MS = 10_000;

/** Die Uhr der Karte (wie im Loop-Panel): tickt nur, solange eine Laufzeit angezeigt wird. */
function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (everyMs <= 0) return;
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

export interface SideMarksProps {
  side: SideStatus | undefined;
  /** Wanduhr für die Laufzeit (ms). */
  now?: number;
  /** Eine Gruppe (Projekt, Host) hat keinen Zustandspunkt: die Zeile sagt selbst „arbeitet“. */
  sayWorking?: boolean;
  /** Beendete Läufe gehören an die Karte der Session, nicht an die Gruppenkarte. */
  showEnded?: boolean;
}

/** Die Marke mit eigener Uhr: ohne vorgegebene Wanduhr tickt sie, solange etwas läuft — ein Hintergrundlauf
 *  ohne Ereignis bleibt so bei der richtigen Laufzeit. Die Ansicht selbst bleibt ohne Zustand. */
export function SideMarks({ now, ...props }: SideMarksProps) {
  const running = (props.side?.stories ?? []).some((s) => s.since !== null || s.running);
  const clock = useNow(now === undefined && running ? RUN_TICK_MS : 0);
  return <SideMarksView {...props} now={now ?? clock} />;
}

export function SideMarksView({
  side,
  now = Date.now(),
  sayWorking = false,
  showEnded = true,
}: SideMarksProps) {
  if (!side) return null;
  // Ein älterer Hub sendet die Ende-Liste nicht.
  const ended = showEnded ? (side.ended ?? []) : [];
  const running = side.stories.filter((s) => s.since !== null || s.running);
  if (side.kinds.length === 0 && ended.length === 0) return null;
  return (
    <span class="side-marks" data-testid="side-marks">
      {side.kinds.map((kind) => {
        const stories = side.stories.filter((s) => s.kind === kind);
        const n = stories.length;
        const label = tOverview(LABEL[kind]);
        const origin = originOf(stories);
        return (
          <span
            key={kind}
            class={`side side-${kind}`}
            data-side={kind}
            data-origin={origin}
            title={`${label}${n > 1 ? ` ×${n}` : ""} — ${tOverview(ORIGIN[origin].word)}: ${stories.map((s) => s.label).join("; ")}`}
          >
            <span class="side-mark" aria-hidden="true" />
            <span class="side-label">
              {label}
              {n > 1 ? ` ×${n}` : ""}
            </span>
            <span class="side-origin" aria-hidden="true">
              {tOverview(ORIGIN[origin].short)}
            </span>
          </span>
        );
      })}
      {ended.map((story) => {
        const failed = story.code !== 0;
        const span = spanText(runSpan(Date.parse(story.endedAt) - Date.parse(story.startedAt)));
        return (
          <span
            key={`ended:${story.id}`}
            class="side side-ended"
            data-side="ended"
            data-result={failed ? "failed" : "ok"}
            title={`${story.label} — ${tOverview(failed ? "overview.side_ended_failed" : "overview.side_ended_ok")}, ${span}`}
          >
            <span class="side-mark" aria-hidden="true" />
            <span class="side-label">
              {failed ? "✗" : "✓"} {runName(story.label)} · {span}
            </span>
          </span>
        );
      })}
      {running.length > 0 && (
        <span class="side-runs" data-testid="side-runs">
          {sayWorking ? `${tOverview("overview.side_working")} · ` : ""}
          {running.slice(0, SIDE_NAMES_SHOWN).map((s, i) => (
            <Fragment key={`${s.kind}:${s.id}`}>
              {i > 0 && " · "}
              <span class="side-run" data-testid="side-run" title={s.label}>
                {runName(s.label)} · {s.since ? spanText(runSpan(now - Date.parse(s.since))) : tOverview("overview.side_running")}
              </span>
            </Fragment>
          ))}
          {running.length > SIDE_NAMES_SHOWN ? ` · ${tOverview("overview.side_more", { n: running.length - SIDE_NAMES_SHOWN })}` : ""}
        </span>
      )}
    </span>
  );
}
