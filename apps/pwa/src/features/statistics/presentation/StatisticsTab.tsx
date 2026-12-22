import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useMemo, useState } from "preact/hooks";
import { ShareBars } from "../../../shared/ui/charts/index.tsx";
import { Button, Card, EmptyState, Segmented, Select } from "../../../shared/ui/index.ts";
import { useStatisticsFrame } from "../application/frame-context.ts";
import { type StatisticsFrame } from "../application/frame.ts";
import { statisticsCsv } from "../domain/csv.ts";
import { DEFAULT_OPEN, parseStatistikState, sinceOf, type Period, type StatistikState } from "../domain/state.ts";
import { CompareBody } from "./CompareBody.tsx";
import { MetricSource } from "./MetricSource.tsx";
import { Section } from "./Section.tsx";
import { formatCount, PERIOD_OPTIONS } from "./stat-format.tsx";
import { AnomalyTable, GateTable, SessionTable, SwarmTable, ToolTable, TurnTable } from "./stat-tables.tsx";
import { StatisticsOverview } from "./StatisticsOverview.tsx";
import { useStatistics } from "../application/use-statistics.ts";
import { tStatistics } from "../i18n.ts";

const STORAGE_KEY = "ancientvoid.statistik.v1";

const write = (frame: StatisticsFrame, state: StatistikState) => frame.store.write(STORAGE_KEY, JSON.stringify(state));

function exportCsv(frame: StatisticsFrame, report: Parameters<typeof statisticsCsv>[0], doneLabel: string): void {
  frame.download(`statistik-export-${new Date().toISOString().slice(0, 10)}.csv`, statisticsCsv(report, doneLabel), "text/csv;charset=utf-8");
}

export function StatisticsTab() {
  const statisticsFrame = useStatisticsFrame();
  const initial = useMemo(() => parseStatistikState(statisticsFrame.store.read(STORAGE_KEY)), []);
  const [period, setPeriod] = useState<Period>(initial.filter.period);
  const [project, setProject] = useState(initial.filter.project);
  const [host, setHost] = useState(initial.filter.host);
  const [harness, setHarness] = useState(initial.filter.harness);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(initial.collapsed);
  const since = useMemo(() => sinceOf(period), [period]);

  // Zustand persistieren (T66.1/T66.3): ein versionierter Schlüssel. Der passive Effect
  // gleicht ab, darf aber nicht der einzige Schreiber sein — BUG-0269: gewinnt ein
  // sofortiges Reload die Race gegen den Effect, war die letzte Auswahl nie gespeichert.
  useEffect(() => {
    write(statisticsFrame, { collapsed, filter: { period, project, host, harness } });
  }, [collapsed, period, project, host, harness]);

  /** BUG-0269: synchron mit der Änderung festschreiben — ein Reload im selben Tick findet den Schnitt. */
  const changeFilter = (patch: Partial<StatistikState["filter"]>) => {
    if (patch.period !== undefined) setPeriod(patch.period);
    if (patch.project !== undefined) setProject(patch.project);
    if (patch.host !== undefined) setHost(patch.host);
    if (patch.harness !== undefined) setHarness(patch.harness);
    write(statisticsFrame, { collapsed, filter: { period: patch.period ?? period, project: patch.project ?? project, host: patch.host ?? host, harness: patch.harness ?? harness } });
  };

  const { report, ai, error } = useStatistics(project, host, harness, since);

  const toggle = (id: string) => setCollapsed(c => ({ ...c, [id]: !(c[id] ?? !DEFAULT_OPEN.includes(id)) }));
  const sectionIds = ["schnitt", "system", "kiserver", "sessions", "zuege", "gates", "tools", "swarms", "anomalien", "vergleich"] as const;
  const setAll = (open: boolean) => {
    const next: Record<string, boolean> = {};
    for (const id of sectionIds) next[id] = !open;
    setCollapsed(next);
  };
  const allCollapsed = sectionIds.every(id => collapsed[id] ?? !DEFAULT_OPEN.includes(id));
  const resetFilter = () => changeFilter({ period: "all", project: "", host: "", harness: "" });

  if (error) return <EmptyState text={`Statistik nicht erreichbar — ${error}`} />;
  if (!report) return <EmptyState text={t("common.loading")} />;
  const filtered = project !== "" || host !== "" || harness !== "" || period !== "all";
  const hosts = ai?.sources.filter(s => s.kind === "hub-host") ?? [];
  const servers = ai === null ? null : ai.sources.filter(s => s.kind === "model-server");

  return (
    <div class="status-page hosts" aria-label={t("common.statistics")}>
      <StatisticsOverview report={report} />
      <div class="stat-bar">
        <Button variant="subtle" onClick={() => setAll(!allCollapsed)}>
          {allCollapsed ? "alle auf" : "alle zu"}
        </Button>
        <Button variant="subtle" onClick={resetFilter} disabled={!filtered}>
          {tStatistics("statistics.reset_cut")}
        </Button>
      </div>

      <Section id="schnitt" title={tStatistics("statistics.cut")} note="Zeitraum · Projekt · Host · Harness" collapsed={collapsed.schnitt ?? false} onToggle={() => toggle("schnitt")}>
        <Segmented label={tStatistics("statistics.period")} value={period} options={PERIOD_OPTIONS} onChange={(p) => changeFilter({ period: p })} />
        <div class="stat-filters">
          <Select
            label={t("newsession.project")}
            value={project}
            onChange={(v) => changeFilter({ project: v })}
            disabled={report.slices.projects.length === 0}
            options={[{ value: "", label: "alle Projekte" }, ...report.slices.projects.map(p => ({ value: p, label: p.split("/").filter(Boolean).pop() ?? p }))]}
          />
          <Select
            label={t("common.host")}
            value={host}
            onChange={(v) => changeFilter({ host: v })}
            disabled={report.slices.hosts.length === 0}
            options={[{ value: "", label: "alle Hosts" }, ...report.slices.hosts.map(h => ({ value: h, label: h }))]}
          />
          <Select
            label={t("status.harness")}
            value={harness}
            onChange={(v) => changeFilter({ harness: v })}
            disabled={report.slices.harnesses.length === 0}
            options={[{ value: "", label: "alle Harness" }, ...report.slices.harnesses.map(h => ({ value: h, label: h }))]}
          />
        </div>
        <p>
          {tStatistics("statistics.rollup")} {report.updatedAt === null ? "noch kein Lauf" : new Date(report.updatedAt).toLocaleString("de-DE")} {tStatistics("statistics.numbers_describe")}
        </p>
        <Button variant="subtle" onClick={() => exportCsv(statisticsFrame, report, tStatistics("statistics.done"))}>
          {tStatistics("statistics.download_csv")}
        </Button>
      </Section>

      <Section id="system" title={tStatistics("statistics.system_hub")} note="unabhängig vom Schnitt" collapsed={collapsed.system ?? true} onToggle={() => toggle("system")}>
        {ai === null ? (
          <p class="stat-note">{tStatistics("statistics.source_unreachable")}</p>
        ) : hosts.length === 0 ? (
          <p class="stat-note">{tStatistics("statistics.host_probe")}</p>
        ) : (
          hosts.map(s => <MetricSource key={s.id} source={s} stepMs={ai.intervalSec * 1000} />)
        )}
      </Section>

      <Section id="kiserver" title={tStatistics("statistics.ai_servers")} note="unabhängig vom Schnitt" collapsed={collapsed.kiserver ?? true} onToggle={() => toggle("kiserver")}>
        {ai === null ? (
          <p class="stat-note">{tStatistics("statistics.source_unreachable")}</p>
        ) : servers !== null && servers.length === 0 ? (
          <p class="stat-note">{tStatistics("statistics.no_sources")}</p>
        ) : (
          servers?.map(s => <MetricSource key={s.id} source={s} stepMs={ai.intervalSec * 1000} />)
        )}
      </Section>

      {report.sessions.length === 0 && report.swarm === null ? (
        <EmptyState text={filtered ? "Keine Session in diesem Schnitt — der Schnitt ist echt leer, nicht kaputt." : "Noch keine Session ausgewertet — der Rollup läuft mit dem ersten Abruf."} />
      ) : (
        <>
          <Section id="sessions" title={t("common.sessions_cap")} note="je Adapter und Modell" collapsed={collapsed.sessions ?? false} onToggle={() => toggle("sessions")}>
            <ShareBars label={t("common.sessions_cap")} rows={topRows(report.sessions.map(s => ({ key: `${s.adapter}\u0000${s.model ?? ""}`, label: `${s.adapter} · ${s.model ?? tStatistics("statistics.modelUnknown")}`, value: s.sessions, text: formatCount(s.sessions), tone: "cpu" as const })))} />
            <SessionTable sessions={report.sessions} />
          </Section>
          <Section id="zuege" title={tStatistics("statistics.turns_tokens")} note="je Adapter und Modell" collapsed={collapsed.zuege ?? true} onToggle={() => toggle("zuege")}>
            <TurnTable turns={report.turns} />
            <p class="stat-note">{tStatistics("statistics.cloud_models")}</p>
          </Section>
          <Section id="gates" title={t("common.approvals")} note="Wartezeiten" collapsed={collapsed.gates ?? true} onToggle={() => toggle("gates")}>
            <GateTable report={report} />
          </Section>
          <Section id="tools" title={tStatistics("statistics.tools")} note="Aufrufe und Fehlerquoten" collapsed={collapsed.tools ?? true} onToggle={() => toggle("tools")}>
            <ShareBars label={tStatistics("statistics.tools")} rows={topRows(report.tools.map(x => ({ key: x.tool ?? "", label: x.tool ?? tStatistics("statistics.name_unbelegt"), value: x.calls, text: formatCount(x.calls), note: x.failureRate === null ? undefined : tStatistics("statistics.errorRate", { pct: Math.round(x.failureRate * 100) }), tone: "cpu" as const })))} />
            <ToolTable report={report} />
          </Section>
          <Section id="swarms" title={tStatistics("statistics.swarms")} note="Projekt-/Zeitraum-Schnitt" collapsed={collapsed.swarms ?? true} onToggle={() => toggle("swarms")}>
            <SwarmTable report={report} filtered={filtered} />
          </Section>
          <Section id="anomalien" title={tStatistics("statistics.anomalies")} note="über Gruppen-p95" collapsed={collapsed.anomalien ?? true} onToggle={() => toggle("anomalien")}>
            <AnomalyTable anomalies={report.anomalies} />
          </Section>
          <Section id="vergleich" title={tStatistics("statistics.period_ab")} note="gleicher Schnitt" collapsed={collapsed.vergleich ?? true} onToggle={() => toggle("vergleich")}>
            <CompareBody report={report} project={project} host={host} harness={harness} periodA={period} />
          </Section>
        </>
      )}
    </div>
  );
}

/** Die acht größten Gruppen als Balken; die Tabelle darunter bleibt vollständig. */
function topRows<T extends { value: number }>(rows: T[]): T[] {
  return rows.sort((a, b) => b.value - a.value).slice(0, 8);
}
