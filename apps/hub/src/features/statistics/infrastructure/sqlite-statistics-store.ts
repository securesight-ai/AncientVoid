import type {
  AnomalyFactRow,
  FactFilter,
  GateFactRow,
  RecoveryFactWrite,
  SessionFactRow,
  SessionFactWrite,
  StatisticsStore,
  StatsDb,
  TeamFactCounts,
  TeamFactWrite,
  ToolFactRow,
  TurnFactRow,
} from "../application/ports.ts";

const FACT_TABLES = ["session_stat_facts", "gate_wait_facts", "tool_stat_facts", "recovery_facts"] as const;

/** WHERE über die Session-Dimensionen; `alias` für Joins auf die Fakten-Tabelle. */
function sessionWhere(filter: FactFilter, alias = ""): { sql: string; params: string[] } {
  const column = (name: string): string => (alias === "" ? name : `${alias}.${name}`);
  const conditions: string[] = [];
  const params: string[] = [];
  const add = (value: string | undefined, condition: string): void => {
    if (value === undefined) return;
    conditions.push(condition);
    params.push(value);
  };
  add(filter.project, `${column("project")} = ?`);
  add(filter.hostId, `${column("host_id")} = ?`);
  add(filter.harness, `${column("harness")} = ?`);
  add(filter.since, `${column("created_at")} >= ?`);
  add(filter.until, `${column("created_at")} <= ?`);
  return { sql: conditions.length > 0 ? " WHERE " + conditions.join(" AND ") : "", params };
}

/** SQLite hinter dem StatisticsStore: eine Transaktion je Session, Cache-Tabellen aus P56. */
export function createSqliteStatisticsStore(db: StatsDb): StatisticsStore {
  const clear = (): void => void db.exec(FACT_TABLES.map((t) => `DELETE FROM ${t};`).join(" "));
  return {
    sessionBasis(id) {
      const row = db.prepare("SELECT basis_last_seq, project, created_at FROM session_stat_facts WHERE session_id = ?").get(id) as
        | { basis_last_seq: number; project: string; created_at: string }
        | undefined;
      return row && { basisLastSeq: row.basis_last_seq, project: row.project, createdAt: row.created_at };
    },
    teamBasis(id) {
      const row = db.prepare("SELECT basis_updated_at, project, created_at FROM team_stat_facts WHERE team_id = ?").get(id) as
        | { basis_updated_at: string; project: string; created_at: string }
        | undefined;
      return row && { basisUpdatedAt: row.basis_updated_at, project: row.project, createdAt: row.created_at };
    },
    clearFacts() {
      db.exec(`${FACT_TABLES.map((t) => `DELETE FROM ${t};`).join(" ")} DELETE FROM team_stat_facts;`);
    },
    writeSession(f: SessionFactWrite, gates: readonly GateFactRow[], tools: readonly ToolFactRow[], recoveries: readonly RecoveryFactWrite[]) {
      db.exec("BEGIN");
      try {
        db.prepare("DELETE FROM session_stat_facts WHERE session_id = ?").run(f.sessionId);
        db.prepare(
          "INSERT INTO session_stat_facts (session_id, adapter, model, wall_ms, active_ms, turns, open_turn, end_reason, basis_last_seq, updated_at, project, host_id, harness, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ).run(f.sessionId, f.adapter, f.model, f.wallMs, f.activeMs, f.turns, f.openTurn ? 1 : 0, f.endReason, f.basisLastSeq, f.updatedAt, f.project, f.hostId, f.harness, f.createdAt);
        db.prepare("DELETE FROM gate_wait_facts WHERE session_id = ?").run(f.sessionId);
        const gate = db.prepare("INSERT INTO gate_wait_facts (session_id, gate_id, tool_name, wait_ms, status) VALUES (?, ?, ?, ?, ?)");
        for (const g of gates) gate.run(f.sessionId, g.gateId, g.toolName, g.waitMs, g.status);
        db.prepare("DELETE FROM tool_stat_facts WHERE session_id = ?").run(f.sessionId);
        const tool = db.prepare("INSERT INTO tool_stat_facts (session_id, tool, calls, failed, ok, error_status_unknown, unanswered) VALUES (?, ?, ?, ?, ?, ?, ?)");
        for (const t of tools) tool.run(f.sessionId, t.tool, t.calls, t.failed, t.ok, t.errorStatusUnknown, t.unanswered);
        db.prepare("DELETE FROM recovery_facts WHERE session_id = ?").run(f.sessionId);
        const recovery = db.prepare("INSERT INTO recovery_facts (session_id, interrupted_at, recovered_at, recovery_ms) VALUES (?, ?, ?, ?)");
        for (const r of recoveries) recovery.run(f.sessionId, r.interruptedAt, r.recoveredAt, r.recoveryMs);
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    writeTeam(t: TeamFactWrite) {
      db.prepare(
        "INSERT OR REPLACE INTO team_stat_facts (team_id, tasks, open_tasks, unknown_tasks, done_tasks, failed_tasks, tasks_with_dispatches, retry_tasks, dispatches, stale_dispatches, basis_updated_at, updated_at, project, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).run(t.teamId, t.tasks, t.openTasks, t.unknownTasks, t.doneTasks, t.failedTasks, t.tasksWithDispatches, t.retryTasks, t.dispatches, t.staleDispatches, t.basisUpdatedAt, t.updatedAt, t.project, t.createdAt);
    },
    prune(keepIds) {
      if (keepIds.length === 0) {
        const before = (db.prepare("SELECT COUNT(*) AS n FROM session_stat_facts").get() as { n: number }).n;
        clear();
        return before;
      }
      const notIn = "NOT IN (" + keepIds.map(() => "?").join(", ") + ")";
      const before = (db.prepare("SELECT COUNT(*) AS n FROM session_stat_facts WHERE session_id " + notIn).get(...keepIds) as { n: number }).n;
      if (before > 0) for (const table of FACT_TABLES) db.prepare("DELETE FROM " + table + " WHERE session_id " + notIn).run(...keepIds);
      return before;
    },
    newestUpdate() {
      return (db.prepare("SELECT MAX(updated_at) AS newest FROM session_stat_facts").get() as { newest: string | null }).newest;
    },
    sliceValues() {
      // SQL identifiers come from the fixed column allowlist below.
      const distinct = (column: "project" | "host_id" | "harness"): string[] =>
        (db.prepare(`SELECT DISTINCT ${column} AS v FROM session_stat_facts WHERE ${column} != '' ORDER BY v`).all() as { v: string }[]).map((r) => r.v);
      return { projects: distinct("project"), hosts: distinct("host_id"), harnesses: distinct("harness") };
    },
    sessionRows(filter) {
      const w = sessionWhere(filter);
      const rows = db.prepare(`SELECT session_id, adapter, model, wall_ms, active_ms, turns, open_turn, end_reason FROM session_stat_facts ${w.sql}`).all(...w.params) as {
        session_id: string; adapter: string; model: string | null; wall_ms: number | null; active_ms: number; turns: number; open_turn: number; end_reason: SessionFactRow["endReason"];
      }[];
      return rows.map((r) => ({ sessionId: r.session_id, adapter: r.adapter, model: r.model, wallMs: r.wall_ms, activeMs: r.active_ms, turns: r.turns, openTurn: r.open_turn === 1, endReason: r.end_reason }));
    },
    turnRows(filter) {
      const w = sessionWhere(filter, "f");
      const rows = db.prepare(
        `SELECT t.session_id, t.turn, t.adapter, t.model, t.started_at, t.ended_at, t.duration_ms, t.tokens, t.tokens_source, t.cost_usd, t.events, t.tool_calls, t.outcome
         FROM turn_metrics t JOIN session_stat_facts f ON f.session_id = t.session_id ${w.sql}`,
      ).all(...w.params) as {
        session_id: string; turn: number; adapter: string; model: string | null; started_at: string; ended_at: string; duration_ms: number;
        tokens: number | null; tokens_source: TurnFactRow["tokensSource"]; cost_usd: number | null; events: number; tool_calls: number; outcome: "ok" | "error";
      }[];
      return rows.map((r) => ({ sessionId: r.session_id, turn: r.turn, adapter: r.adapter, model: r.model, startedAt: r.started_at, endedAt: r.ended_at, durationMs: r.duration_ms, tokens: r.tokens, tokensSource: r.tokens_source, costUsd: r.cost_usd, events: r.events, toolCalls: r.tool_calls, outcome: r.outcome }));
    },
    gateRows(filter) {
      const w = sessionWhere(filter);
      const rows = db.prepare(`SELECT gate_id, tool_name, wait_ms, status FROM gate_wait_facts WHERE session_id IN (SELECT session_id FROM session_stat_facts ${w.sql})`).all(...w.params) as {
        gate_id: string; tool_name: string | null; wait_ms: number | null; status: GateFactRow["status"];
      }[];
      return rows.map((r) => ({ gateId: r.gate_id, toolName: r.tool_name, waitMs: r.wait_ms, status: r.status }));
    },
    toolRows(filter) {
      const w = sessionWhere(filter);
      const rows = db.prepare(
        `SELECT tool, SUM(calls) AS calls, SUM(failed) AS failed, SUM(ok) AS ok, SUM(error_status_unknown) AS unknown, SUM(unanswered) AS unanswered
         FROM tool_stat_facts WHERE session_id IN (SELECT session_id FROM session_stat_facts ${w.sql}) GROUP BY tool ORDER BY tool`,
      ).all(...w.params) as { tool: string; calls: number; failed: number; ok: number; unknown: number; unanswered: number }[];
      return rows.map((r) => ({ tool: r.tool, calls: r.calls, failed: r.failed, ok: r.ok, errorStatusUnknown: r.unknown, unanswered: r.unanswered }));
    },
    recoveryMs(filter) {
      const w = sessionWhere(filter);
      return (db.prepare(`SELECT recovery_ms FROM recovery_facts WHERE session_id IN (SELECT session_id FROM session_stat_facts ${w.sql})`).all(...w.params) as { recovery_ms: number | null }[]).map((r) => r.recovery_ms);
    },
    anomalyRows(filter): AnomalyFactRow[] {
      const w = sessionWhere(filter);
      const rows = db.prepare(`SELECT session_id, adapter, model, project, created_at, wall_ms, turns FROM session_stat_facts ${w.sql}`).all(...w.params) as {
        session_id: string; adapter: string; model: string | null; project: string; created_at: string; wall_ms: number | null; turns: number;
      }[];
      return rows.map((r) => ({ sessionId: r.session_id, adapter: r.adapter, model: r.model, project: r.project, createdAt: r.created_at, wallMs: r.wall_ms, turns: r.turns }));
    },
    teamRows(filter): TeamFactCounts[] {
      const conditions: string[] = [];
      const params: string[] = [];
      if (filter.project !== undefined) { conditions.push("project = ?"); params.push(filter.project); }
      if (filter.since !== undefined) { conditions.push("created_at >= ?"); params.push(filter.since); }
      if (filter.until !== undefined) { conditions.push("created_at <= ?"); params.push(filter.until); }
      const where = conditions.length > 0 ? " WHERE " + conditions.join(" AND ") : "";
      const rows = db.prepare(`SELECT team_id, tasks, open_tasks, unknown_tasks, done_tasks, failed_tasks, tasks_with_dispatches, retry_tasks, dispatches, stale_dispatches FROM team_stat_facts${where}`).all(...params) as {
        tasks: number; open_tasks: number; unknown_tasks: number; done_tasks: number; failed_tasks: number; tasks_with_dispatches: number; retry_tasks: number; dispatches: number; stale_dispatches: number;
      }[];
      return rows.map((r) => ({ tasks: r.tasks, openTasks: r.open_tasks, unknownTasks: r.unknown_tasks, doneTasks: r.done_tasks, failedTasks: r.failed_tasks, tasksWithDispatches: r.tasks_with_dispatches, retryTasks: r.retry_tasks, dispatches: r.dispatches, staleDispatches: r.stale_dispatches }));
    },
  };
}
