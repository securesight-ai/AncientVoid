import { t } from "../../../shared/i18n/index.ts";
import type { StatisticsFrame } from "../application/frame.ts";
import { useStatisticsFrame } from "../application/frame-context.ts";
import { AiMetricsPage } from "./AiMetricsPage.tsx";
import { HostsPage } from "./HostsPage.tsx";
import { InferencePage } from "./InferencePage.tsx";
import { StatisticsTab } from "./StatisticsTab.tsx";
import { tStatistics } from "../i18n.ts";

/**
 * EPIC-P56 T56.3/T56.4 + EPIC-P66: die eine Metrik-Zentrale — konsolidierte
 * Kennzahlen aus dem Rollup-Cache (ADR-0079) plus System- und KI-Server-
 * Sektionen aus dem unveränderten Aimetrics-Report (EPIC-P59, keine zweite
 * Wahrheit). Beschreibend, kein Modell-Ranking. Jede Verteilung zeigt
 * p50/p90/p95 + n; Klein-n gekennzeichnet, Fehlendes bleibt sichtbar (nie 0).
 * Sektionen klappen auf/zu, der Zustand und der Schnitt überleben Reloads
 * (`ancientvoid.statistik.v1`, fail-safe).
 */

/** BUG-0257: Reiter der einen Analyse-Seite — URL ist der Zustand (route.ts). */
export type StatTab = "statistik" | "hosts" | "metriken" | "inferenz" | "evaluation";

const statTabs = (hashes: StatisticsFrame["hashes"]): readonly { id: StatTab; label: string; hash: string }[] => [
  { id: "statistik", label: t("dock.statistics"), hash: hashes.statistik },
  { id: "hosts", label: tStatistics("statistics.tab"), hash: hashes.hosts },
  { id: "metriken", label: t("dock.aimetrics"), hash: hashes.metriken },
  { id: "inferenz", label: t("common.inference"), hash: hashes.inferenz },
  { id: "evaluation", label: t("evaluation.tab"), hash: hashes.evaluation },
];

/**
 * BUG-0257: die eine Analyse-Seite. Statistik (EPIC-P56/P66), Metriken
 * (EPIC-P59) und Inferenz/Token-Tempo (EPIC-P79) sind Reiter einer Seite —
 * ein Navigations-Eintrag, ein Icon. Der aktive Reiter steht in der URL
 * (`#/statistik/<tab>`), Altlinks leitet route.ts um.
 */
export function StatisticsPage({ tab = "statistik" }: { tab?: StatTab }) {
  const statisticsFrame = useStatisticsFrame();
  const { hashes, evaluationTab } = statisticsFrame;
  return (
    <>
      <div class="stat-tabs" role="tablist" aria-label={t("dock.statisticsTitle")}>
        {statTabs(hashes).map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={x.id === tab} class={x.id === tab ? "active" : ""} onClick={() => {
            if (x.id !== tab) location.hash = x.hash;
          }}>
            {x.label}
          </button>
        ))}
      </div>
      {tab === "hosts" ? <HostsPage /> : tab === "metriken" ? <AiMetricsPage /> : tab === "inferenz" ? <InferencePage /> : tab === "evaluation" ? evaluationTab() : <StatisticsTab />}
    </>
  );
}
