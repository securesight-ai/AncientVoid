import type { OverviewSession } from "../application/ports.ts";
import { ago } from "../domain/ago.ts";
import { standFacts, type StandFact } from "../domain/stand.ts";
import { standAge, standLabel } from "./stand-label.ts";
import { tOverview } from "../i18n.ts";

function factText(fact: StandFact): string {
  switch (fact.kind) {
    case "changed":
      return tOverview(fact.truncated ? "overview.stand_changed_more" : fact.count === 1 ? "overview.stand_changed_one" : "overview.stand_changed", { n: fact.count });
    case "ahead":
      return tOverview(fact.count === 1 ? "overview.stand_ahead_one" : "overview.stand_ahead", { n: fact.count });
    case "pr":
      return [
        tOverview("overview.stand_pr", { n: fact.number }),
        fact.ci === "pending" ? tOverview("overview.stand_ci_pending") : fact.ci === "green" ? tOverview("overview.stand_ci_green") : fact.ci === "red" ? tOverview("overview.stand_label_ci_red") : null,
      ]
        .filter((part) => part !== null)
        .join(" · ");
    case "stale":
      return tOverview("overview.stand_stale", { error: fact.error });
  }
}

/**
 * EPIC-P123 T123.5 / ADR-0165: Etikett und Faktenzeile einer Karte. Beides zeigt die PWA, wie der Hub
 * es liefert; Zahlen stehen nur bei gemessenen Werten. Alles ist reiner Text — ein PR-Titel mit
 * Auszeichnung oder Anweisung wird nie ausgeführt (PRD §8.5).
 */
export function StandLine({ session }: { session: OverviewSession }) {
  const stand = session.stand;
  if (!stand) return null;
  const parts = standFacts(session).map(factText);
  const age = standAge(stand.source, stand.measuredAt, ago);
  if (age !== "") parts.push(age);
  return (
    <div class="stand-line" data-testid="session-stand" data-stand-group={stand.group} data-stand-label={stand.label}>
      <span class={`stand-label stand-${stand.group}`}>{standLabel(stand.label)}</span>
      {parts.length > 0 && <span class="stand-facts dim">{parts.join(" · ")}</span>}
    </div>
  );
}
