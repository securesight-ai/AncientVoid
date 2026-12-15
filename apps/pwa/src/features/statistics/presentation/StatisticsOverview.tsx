import { t } from "../../../shared/i18n/index.ts";
import type { StatisticsReport } from "@ancientvoid/contracts";
import { StatTile } from "../../../shared/ui/charts/index.tsx";
import { Card } from "../../../shared/ui/index.ts";
import { formatCount, ratio } from "./stat-format.tsx";
import { tStatistics } from "../i18n.ts";

/** T81.12: Kopf des Reiters. Nur Summen aus dem Schnitt, Fehlerquote nur aus belegten Ergebnissen. */
export function StatisticsOverview({ report }: { report: StatisticsReport }) {
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const failed = sum(report.tools.map(x => x.failed));
  const evidenced = failed + sum(report.tools.map(x => x.ok));
  return (
    <Card aria-label={tStatistics("statistics.overview")} class="hosts-hero">
      <div class="stat-tiles">
        <StatTile label={t("common.sessions_cap")} value={formatCount(sum(report.sessions.map(s => s.sessions)))} note={tStatistics("statistics.openCount", { n: sum(report.sessions.map(s => s.openSessions)) })} />
        <StatTile label={tStatistics("statistics.turns")} value={formatCount(sum(report.turns.map(x => x.turns)))} note={tStatistics("statistics.failedCount", { n: sum(report.turns.map(x => x.failedTurns)) })} />
        <StatTile label={tStatistics("statistics.tools")} value={formatCount(sum(report.tools.map(x => x.calls)))} note={tStatistics("statistics.evidencedRate", { pct: ratio(failed, evidenced), n: formatCount(evidenced) })} />
        <StatTile label={tStatistics("statistics.anomalies")} value={formatCount(report.anomalies.length)} />
      </div>
    </Card>
  );
}
