import type { SideStatus, SideStatusKind } from "@ancientvoid/contracts";
import { tOverview } from "../i18n.ts";

/**
 * EPIC-P100 T100.4 / ADR-0157: die Nebenstatus neben dem Hauptstatus — höchstens drei Marken (je Art eine),
 * nie eine je Story (PM100-3). Farbe, Form und Wort sagen dasselbe (P43): Raute = Background Task,
 * Dreieck = Sub-Agents, offenes Quadrat = Cron. Ersetzt „bereit“ nie.
 */
const LABEL: Record<SideStatusKind, "overview.side_background" | "overview.side_subagents" | "overview.side_cron"> = {
  background: "overview.side_background",
  subagents: "overview.side_subagents",
  cron: "overview.side_cron",
};

export function SideMarks({ side }: { side: SideStatus | undefined }) {
  if (!side || side.kinds.length === 0) return null;
  return (
    <span class="side-marks" data-testid="side-marks">
      {side.kinds.map((kind) => {
        const n = side.stories.filter((s) => s.kind === kind).length;
        const label = tOverview(LABEL[kind]);
        return (
          <span key={kind} class={`side side-${kind}`} data-side={kind} title={label}>
            <span class="side-mark" aria-hidden="true" />
            <span class="side-label">{label}{n > 1 ? ` ×${n}` : ""}</span>
          </span>
        );
      })}
    </span>
  );
}
