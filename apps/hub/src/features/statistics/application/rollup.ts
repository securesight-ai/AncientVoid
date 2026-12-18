import {
  type GateWaitStatistics,
  type NormalizedEvent,
  type SessionAnomaly,
  type SessionStatistics,
  STATISTICS_MIN_SAMPLE,
  type StatisticsDistribution,
  type Swarm,
  type SwarmTaskStatistics,
  type ToolStatistics,
  type TurnStatistics,
} from "@ancientvoid/contracts";
import type { StatisticsStore } from "./ports.ts";
import { statisticsDistribution } from "./distribution.ts";
import { type GateWaitInterval, aggregateGateWaitStatistics, deriveGateWaitIntervals } from "./gate-wait.ts";
import { deriveRecoveryIntervals, type RecoveryInterval } from "./session-facts.ts";
import { type DeriveTurns, type SessionFacts, deriveSessionFacts } from "./session-facts.ts";
import { aggregateSessionStatistics } from "./session-statistics.ts";
import { aggregateTurnStatistics } from "./turn-statistics.ts";
import { sumSwarmTaskCounts, swarmTaskCounts } from "./swarm-statistics.ts";
import { type ToolCallFact, deriveToolCallFacts, toolStatisticsOf } from "./tool-statistics.ts";

interface SessionRecordRef {
  id: string;
  adapter: string;
  model: string | null;
  lastSeq: number;
  /** T56.3: Schnitte — Quelle ist der SessionRecord, nie das Journal. */
  project: string;
  hostId: string;
  harness: string;
  createdAt: string;
}

/** T56.3: Schnitt der Leseseite — ISO-Zeitstempel grenzen über created_at ein. */
export interface StatisticsFilter {
  project?: string;
  hostId?: string;
  harness?: string;
  since?: string;
  until?: string;
}

/** Was der Rollup an Quellen braucht — Journal und Swarm-Record bleiben Wahrheit (K7). */
export interface RollupSource {
  records(): SessionRecordRef[];
  events(id: string): Promise<readonly NormalizedEvent[]>;
  swarms(): readonly Swarm[];
}

export interface RollupResult {
  sessionsUpdated: number;
  sessionsRemoved: number;
  swarmsUpdated: number;
}

/**
 * P56 T56.2: schreibt abgeleitete Statistik-Fakten in SQLite-Caches und macht
 * sie nachführbar — basis_last_seq bzw. basis_updated_at entscheiden, ob eine
 * Quelle neu abgeleitet wird. Alles ist per rebuild() aus den Quellen
 * rekonstruierbar; die Caches sind keine zweite Wahrheit.
 */
export class StatisticsRollup {
  private readonly store: StatisticsStore;
  private readonly source: RollupSource;
  private readonly deriveTurns: DeriveTurns;

  constructor(store: StatisticsStore, source: RollupSource, deriveTurns: DeriveTurns) {
    this.store = store;
    this.source = source;
    this.deriveTurns = deriveTurns;
  }

  /** Inkrementeller Lauf: nur veränderte Sessions/Swarms werden neu abgeleitet. */
  async run(): Promise<RollupResult> {
    const now = new Date().toISOString();
    let sessionsUpdated = 0;
    for (const record of this.source.records()) {
      const cached = this.store.sessionBasis(record.id);
      // Zeilen ohne Dimensionen stammen von vor Migration 37 — einmal neu
      // ableiten, damit die Schnitte lückenlos sind (dann konvergiert es).
      if (cached !== undefined && cached.basisLastSeq >= record.lastSeq && cached.project !== "" && cached.createdAt !== "") continue;
      const events = await this.source.events(record.id);
      this.writeSession(record, now, deriveSessionFacts(events, { sessionId: record.id, adapter: record.adapter, model: record.model }, this.deriveTurns), deriveGateWaitIntervals(events), deriveToolCallFacts(events, { sessionId: record.id }), deriveRecoveryIntervals(events, record.id));
      sessionsUpdated++;
    }
    let swarmsUpdated = 0;
    for (const swarm of this.source.swarms()) {
      const cached = this.store.teamBasis(swarm.id);
      if (cached !== undefined && cached.basisUpdatedAt === swarm.updatedAt && cached.project !== "" && cached.createdAt !== "") continue;
      this.store.writeTeam({ teamId: swarm.id, ...swarmTaskCounts(swarm), basisUpdatedAt: swarm.updatedAt, updatedAt: now, project: swarm.project, createdAt: swarm.createdAt });
      swarmsUpdated++;
    }
    const sessionsRemoved = this.store.prune(this.source.records().map((r) => r.id));
    return { sessionsUpdated, sessionsRemoved, swarmsUpdated };
  }

  /** Vollständiger Neuaufbau aus den Quellen — deterministisch, gleiche Eingabe ⇒ gleiche Fakten. */
  async rebuild(): Promise<RollupResult> {
    this.store.clearFacts();
    return this.run();
  }

  private writeSession(record: SessionRecordRef, now: string, facts: SessionFacts | null, gates: readonly GateWaitInterval[], tools: readonly ToolCallFact[], recoveries: readonly RecoveryInterval[]): void {
    this.store.writeSession(
      {
        sessionId: record.id, adapter: record.adapter, model: record.model, wallMs: facts?.wallMs ?? null, activeMs: facts?.activeMs ?? 0,
        turns: facts?.turns ?? 0, openTurn: facts?.openTurn === true, endReason: facts?.endReason ?? null, basisLastSeq: record.lastSeq,
        updatedAt: now, project: record.project, hostId: record.hostId, harness: record.harness, createdAt: record.createdAt,
      },
      gates,
      toolCounts(tools).map((entry) => ({ ...entry, tool: entry.tool ?? "" })),
      recoveries,
    );
  }

  // — Leseseite: T56.3 liest nur diese Aggregate, nie die Journals direkt —

  /** Frischeste Fakten-Zeile — Rollup-Alter für die Seite (null: noch kein Lauf). */
  updatedAt(): string | null {
    return this.store.newestUpdate();
  }

  /** Verfügbare Schnittwerte für die Filterauswahl — aus dem Cache, nicht aus den Quellen. */
  sliceValues(): { projects: string[]; hosts: string[]; harnesses: string[] } {
    return this.store.sliceValues();
  }

  sessionStatistics(filter: StatisticsFilter = {}): SessionStatistics[] {
    return aggregateSessionStatistics(this.store.sessionRows(filter));
  }

  /** Zug-/Token-Statistik über den turn_metrics-Cache, geschnitten wie die Session-Fakten. */
  turnStatistics(filter: StatisticsFilter = {}): TurnStatistics[] {
    return aggregateTurnStatistics(this.store.turnRows(filter));
  }

  gateWaitStatistics(filter: StatisticsFilter = {}): GateWaitStatistics | null {
    const rows = this.store.gateRows(filter);
    return rows.length === 0 ? null : aggregateGateWaitStatistics(rows);
  }

  toolStatistics(filter: StatisticsFilter = {}): ToolStatistics[] {
    return this.store.toolRows(filter).map((r) => toolStatisticsOf(r.tool === "" ? null : r.tool, { calls: r.calls, failed: r.failed, ok: r.ok, errorStatusUnknown: r.errorStatusUnknown, unanswered: r.unanswered }));
  }

  recoveryDistribution(filter: StatisticsFilter = {}): StatisticsDistribution {
    return statisticsDistribution(this.store.recoveryMs(filter));
  }

  /**
   * T56.4: Sessions über dem p95 ihrer Adapter-/Modell-Gruppe (Wallzeit oder
   * Zugzahl) — Klein-n-Gruppen melden keine Anomalien; das Gruppen-p95
   * schließt die Session selbst ein. Kandidaten für Runaway-Analyse, kein Urteil.
   */
  sessionAnomalies(filter: StatisticsFilter = {}): SessionAnomaly[] {
    const rows = this.store.anomalyRows(filter);
    interface GroupP95 {
      p95Wall: number | null;
      p95Turns: number;
      small: boolean;
    }
    const groups = new Map<string, { adapter: string; model: string | null; rows: typeof rows }>();
    for (const r of rows) {
      const key = `${r.adapter}\u0000${r.model ?? ""}`;
      const group = groups.get(key) ?? { adapter: r.adapter, model: r.model, rows: [] as typeof rows };
      group.rows.push(r);
      groups.set(key, group);
    }
    const p95s = new Map<string, GroupP95>();
    for (const [key, group] of groups) {
      const wall = statisticsDistribution(group.rows.map(r => r.wallMs));
      const turns = statisticsDistribution(group.rows.map(r => r.turns));
      p95s.set(key, { p95Wall: wall.p95, p95Turns: turns.p95 ?? 0, small: wall.n + wall.missing < STATISTICS_MIN_SAMPLE });
    }
    const anomalies: SessionAnomaly[] = [];
    for (const [key, group] of groups) {
      const p95 = p95s.get(key)!;
      if (p95.small) continue;
      for (const r of group.rows) {
        if ((r.wallMs !== null && p95.p95Wall !== null && r.wallMs > p95.p95Wall) || r.turns > p95.p95Turns) {
          anomalies.push({
            sessionId: r.sessionId,
            adapter: r.adapter,
            model: r.model,
            project: r.project,
            createdAt: r.createdAt,
            wallMs: r.wallMs,
            wallP95: p95.p95Wall,
            turns: r.turns,
            turnsP95: p95.p95Turns,
          });
        }
      }
    }
    return anomalies.sort((a, b) => (b.wallMs ?? 0) - (a.wallMs ?? 0));
  }

  /**
   * Swarm-Zahlen folgen dem Projekt-/Zeitraum-Schnitt. Host und Harness sind
   * keine Swarm-Dimensionen (ein Swarm gehört zum Hub, nicht zu einem Harness) —
   * solche Filter wirken hier bewusst nicht.
   */
  swarmTaskStatistics(filter: StatisticsFilter = {}): SwarmTaskStatistics | null {
    const rows = this.store.teamRows(filter);
    return rows.length === 0 ? null : sumSwarmTaskCounts(rows.length, rows);
  }
}

/** Additive Zählung je Tool für eine Session (Cache-Zeile je Name, '' = unbelegt). */
function toolCounts(facts: readonly ToolCallFact[]): { tool: string | null; calls: number; failed: number; ok: number; errorStatusUnknown: number; unanswered: number }[] {
  const perTool = new Map<string, { tool: string | null; calls: number; failed: number; ok: number; errorStatusUnknown: number; unanswered: number }>();
  for (const fact of facts) {
    const key = fact.tool ?? "\u0000null";
    const entry = perTool.get(key) ?? { tool: fact.tool, calls: 0, failed: 0, ok: 0, errorStatusUnknown: 0, unanswered: 0 };
    entry.calls++;
    if (fact.result === "failed") entry.failed++;
    else if (fact.result === "ok") entry.ok++;
    else if (fact.result === "unknown") entry.errorStatusUnknown++;
    else entry.unanswered++;
    perTool.set(key, entry);
  }
  return [...perTool.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, entry]) => entry);
}
