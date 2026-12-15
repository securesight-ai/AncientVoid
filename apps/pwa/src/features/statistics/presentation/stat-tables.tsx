import { t } from "../../../shared/i18n/index.ts";
import type { SessionAnomaly, SessionStatistics, StatisticsReport, TurnStatistics } from "@ancientvoid/contracts";
import { Distribution, formatCount, formatMs, ratio } from "./stat-format.tsx";
import { tStatistics } from "../i18n.ts";

export function SessionTable({ sessions }: { sessions: SessionStatistics[] }) {
  if (sessions.length === 0) return <p class="stat-note">{tStatistics("statistics.no_sessions")}</p>;
  return (
    <div class="stat-scroll"><table>
      <thead>
        <tr>
          <th>{tStatistics("statistics.adapter_model")}</th>
          <th>{t("common.sessions_cap")}</th>
          <th>{tStatistics("statistics.end")}</th>
          <th>{tStatistics("statistics.wall_time")}</th>
          <th>{tStatistics("statistics.active")}</th>
          <th>{tStatistics("statistics.turns_session")}</th>
        </tr>
      </thead>
      <tbody>
        {sessions.map(s => (
          <tr key={`${s.adapter}\u0000${s.model ?? ""}`}>
            <td>
              {s.adapter}
              {s.model !== null ? ` · ${s.model}` : " · Modell unbelegt"}
            </td>
            <td>{formatCount(s.sessions)}{s.openSessions > 0 ? ` (${formatCount(s.openSessions)} offen)` : ""}</td>
            <td>
              {s.endReasons.completed > 0 && `fertig ${formatCount(s.endReasons.completed)}`}
              {s.endReasons.error > 0 && `, Fehler ${formatCount(s.endReasons.error)}`}
              {s.endReasons.interrupted > 0 && `, unterbrochen ${formatCount(s.endReasons.interrupted)}`}
              {s.endReasons.stopped > 0 && `, gestoppt ${formatCount(s.endReasons.stopped)}`}
              {s.openSessions > 0 && `, Grund offen ${formatCount(s.openSessions)}`}
            </td>
            <td><Distribution d={s.wallMs} unit="ms" /></td>
            <td><Distribution d={s.activeMs} unit="ms" /></td>
            <td><Distribution d={s.turnsPerSession} unit="count" /></td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}

export function TurnTable({ turns }: { turns: TurnStatistics[] }) {
  if (turns.length === 0) return <p class="stat-note">{tStatistics("statistics.no_turns")}</p>;
  return (
    <div class="stat-scroll"><table>
      <thead>
        <tr>
          <th>{tStatistics("statistics.adapter_model")}</th>
          <th>{tStatistics("statistics.turns")}</th>
          <th>{tStatistics("statistics.turn_duration")}</th>
          <th>{tStatistics("statistics.tokens_turn")}</th>
        </tr>
      </thead>
      <tbody>
        {turns.map(t => (
          <tr key={`${t.adapter}\u0000${t.model ?? ""}`}>
            <td>
              {t.adapter}
              {t.model !== null ? ` · ${t.model}` : " · Modell unbelegt"}
            </td>
            <td>
              {formatCount(t.turns)}
              {t.failedTurns > 0 ? `, ${formatCount(t.failedTurns)} fehlgeschlagen` : ""}
              {t.estimatedTokenTurns > 0 ? `, ${formatCount(t.estimatedTokenTurns)} geschätzt` : ""}
            </td>
            <td><Distribution d={t.durationMs} unit="ms" /></td>
            <td><Distribution d={t.tokens} unit="tokens" /></td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}

export function GateTable({ report }: { report: StatisticsReport }) {
  const g = report.gateWait;
  if (g === null) return <p class="stat-note">{tStatistics("statistics.no_approvals")}</p>;
  return (
    <div class="stat-scroll"><table>
      <tbody>
        <tr><th scope="row">{tStatistics("statistics.gates")}</th><td>{formatCount(g.gates)}</td></tr>
        <tr><th scope="row">{t("approvals.answer_verb")}</th><td>{formatCount(g.answered)} ({ratio(g.answered, g.gates)})</td></tr>
        <tr><th scope="row">{tStatistics("statistics.expired")}</th><td>{formatCount(g.timedOut)}</td></tr>
        <tr><th scope="row">{tStatistics("statistics.open_no_answer")}</th><td>{formatCount(g.open)}</td></tr>
        <tr><th scope="row">{tStatistics("statistics.immediately_allowed")}</th><td>{formatCount(g.autoApproved)}</td></tr>
        <tr><th scope="row">{tStatistics("statistics.wait_time")}</th><td><Distribution d={g.waitMs} unit="ms" /></td></tr>
      </tbody>
    </table></div>
  );
}

export function ToolTable({ report }: { report: StatisticsReport }) {
  if (report.tools.length === 0) return <p class="stat-note">{tStatistics("statistics.no_tools")}</p>;
  return (
    <div class="stat-scroll"><table>
      <thead>
        <tr>
          <th>{tStatistics("statistics.tool")}</th>
          <th>{tStatistics("statistics.calls")}</th>
          <th>{tStatistics("statistics.errors_evidenced")}</th>
          <th>{tStatistics("statistics.without_result")}</th>
        </tr>
      </thead>
      <tbody>
        {report.tools.map((tl) => (
          <tr key={tl.tool ?? ""}>
            <td>{tl.tool ?? tStatistics("statistics.name_unbelegt")}</td>
            <td>{formatCount(tl.calls)}</td>
            <td>
              {tl.failureRate === null ? "—" : `${Math.round(tl.failureRate * 100)} %`}
              <small> ({formatCount(tl.failed + tl.ok)} {tStatistics("statistics.evidenced")} {formatCount(tl.errorStatusUnknown)} {tStatistics("statistics.unknown_paren")}</small>
            </td>
            <td>{formatCount(tl.unanswered)}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}

export function SwarmTable({ report, filtered }: { report: StatisticsReport; filtered: boolean }) {
  const tm = report.swarm;
  if (tm === null) return <p class="stat-note">{tStatistics("statistics.no_swarms")}</p>;
  return (
    <div>
      <div class="stat-scroll"><table>
        <tbody>
          <tr><th scope="row">{tStatistics("statistics.swarms_tasks")}</th><td>{formatCount(tm.swarms)} · {formatCount(tm.tasks)}</td></tr>
          <tr><th scope="row">{tStatistics("statistics.ends")}</th><td>{tStatistics("statistics.done")} {formatCount(tm.done)}{tStatistics("statistics.failed")} {formatCount(tm.failed)}{tStatistics("statistics.open")} {formatCount(tm.open)}{tStatistics("statistics.unknown")} {formatCount(tm.unknown)}</td></tr>
          <tr><th scope="row">{tStatistics("statistics.worker_end_rate")}</th><td>{tm.workerEndRate === null ? "—" : `${Math.round(tm.workerEndRate * 100)} %`}</td></tr>
          <tr><th scope="row">{tStatistics("statistics.retry_rate")}</th><td>{tm.retryRate === null ? "—" : `${Math.round(tm.retryRate * 100)} %`}</td></tr>
        </tbody>
      </table></div>
      <p class="stat-note">{tStatistics("statistics.done_note")}{filtered ? "" : " (hier ungeschnitten)"}{tStatistics("statistics.but_no_cut")}</p>
    </div>
  );
}

export function AnomalyTable({ anomalies }: { anomalies: SessionAnomaly[] }) {
  if (anomalies.length === 0) return <p class="stat-note">{tStatistics("statistics.no_anomalies")}</p>;
  return (
    <div class="stat-scroll"><table>
      <thead>
        <tr>
          <th>{t("common.session_cap")}</th>
          <th>{tStatistics("statistics.adapter_model")}</th>
          <th>{tStatistics("statistics.wall_p95")}</th>
          <th>{tStatistics("statistics.turns_p95")}</th>
        </tr>
      </thead>
      <tbody>
        {anomalies.map(a => (
          <tr key={a.sessionId}>
            <td><code>{a.sessionId.slice(0, 12)}…</code></td>
            <td>
              {a.adapter}
              {a.model !== null ? ` · ${a.model}` : ""}
            </td>
            <td>{a.wallMs === null || a.wallP95 === null ? "—" : `${formatMs(a.wallMs)} > ${formatMs(a.wallP95)}`}</td>
            <td>{formatCount(a.turns)} {tStatistics("statistics.gt")} {formatCount(a.turnsP95)}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}
