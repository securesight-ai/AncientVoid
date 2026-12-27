import type { SideStatus, SideStatusKind } from "@ancientvoid/contracts";
import { tSession } from "../i18n.ts";
import { originOf } from "../domain/side-origin.ts";

/**
 * EPIC-P100 T100.4 / ADR-0157: die Nebenstatus neben dem Hauptstatus — höchstens drei Marken (je Art eine),
 * nie eine je Story (PM100-3). Farbe, Form und Wort sagen dasselbe (P43): Raute = Background Task,
 * Dreieck = Sub-Agents, offenes Quadrat = Cron. Ersetzt „bereit“ nie.
 * EPIC-P123 T123.7 / ADR-0161: die Marke trägt ihre Herkunft (Kürzel H bzw. A, nicht nur Farbe); Name und
 * Laufzeit jeder Geschichte stehen in der Sektion „Nebenläufe“ darunter.
 */
const LABEL: Record<SideStatusKind, "session.side_background" | "session.side_subagents" | "session.side_cron"> = {
  background: "session.side_background",
  subagents: "session.side_subagents",
  cron: "session.side_cron",
};

const ORIGIN = {
  harness: { word: "session.side_origin_harness", short: "session.side_origin_harness_short" },
  agent: { word: "session.side_origin_agent", short: "session.side_origin_agent_short" },
  mixed: { word: "session.side_origin_mixed", short: "session.side_origin_mixed_short" },
} as const;

export function SideMarks({ side }: { side: SideStatus | undefined }) {
  if (!side || side.kinds.length === 0) return null;
  return (
    <span class="side-marks" data-testid="side-marks">
      {side.kinds.map((kind) => {
        const stories = side.stories.filter((s) => s.kind === kind);
        const n = stories.length;
        const label = tSession(LABEL[kind]);
        const origin = originOf(stories);
        return (
          <span
            key={kind}
            class={`side side-${kind}`}
            data-side={kind}
            data-origin={origin}
            title={`${label}${n > 1 ? ` ×${n}` : ""} — ${tSession(ORIGIN[origin].word)}: ${stories.map((s) => s.label).join("; ")}`}
          >
            <span class="side-mark" aria-hidden="true" />
            <span class="side-label">
              {label}
              {n > 1 ? ` ×${n}` : ""}
            </span>
            <span class="side-origin" aria-hidden="true">
              {tSession(ORIGIN[origin].short)}
            </span>
          </span>
        );
      })}
    </span>
  );
}
