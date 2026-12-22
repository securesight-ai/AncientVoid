import { useAiMetrics } from "../application/use-ai-metrics.ts";
import { Card, EmptyState } from "../../../shared/ui/index.ts";
import { MetricSource } from "./MetricSource.tsx";
import { tStatistics } from "../i18n.ts";

/**
 * EPIC-P59 (ADR-0078): Metrik-Seite — Auslastung des lokalen KI-Servers.
 * Zeigt nur was der Hub gemessen meldet; jede Zahl trägt Quelle und Alter
 * (ADR-0023). Offline bleiben die letzten Daten plus Zeitstempel stehen,
 * kein Whiteout (K10). Der Poll folgt dem Intervall des Reports.
 * EPIC-P66: Wert-/Altersformat geteilt mit der Statistik-Zentrale
 * (metric-format.ts).
 */

export function AiMetricsPage() {
  const { report, stale } = useAiMetrics();
  if (!report) return <EmptyState text={stale ? "keine Daten — der Hub meldet nicht" : "lädt …"} />;
  if (report.sources.length === 0) return <EmptyState text={tStatistics("statistics.no_sources2")} />;
  return (
    <div class="status-page hosts">
      {stale && <p class="stat-note" role="status">{tStatistics("statistics.no_fresh")}</p>}
      {report.sources.map((source) => (
        <Card key={source.id} aria-label={`Metrik-Quelle ${source.label}`} class="hosts-hero">
          <MetricSource source={source} stepMs={report.intervalSec * 1000} />
        </Card>
      ))}
    </div>
  );
}
