import type { SessionStatistics, StatisticsReport } from "@ancientvoid/contracts";
import { useEffect, useState } from "preact/hooks";
import { Segmented } from "../../../shared/ui/index.ts";
import { useStatisticsFrame } from "../application/frame-context.ts";
import { sinceOf, type Period } from "../domain/state.ts";
import { formatCount, formatMs, PERIOD_OPTIONS } from "./stat-format.tsx";
import { tStatistics } from "../i18n.ts";

/**
 * T56.4 A/B: derselbe Schnitt (Projekt/Host/Harness) in zwei Zeiträumen
 * nebeneinander — für Plugin-An/aus- oder Modellwechsel-Betrachtung (P55).
 */
export function CompareBody({ report, project, host, harness, periodA }: { report: StatisticsReport; project: string; host: string; harness: string; periodA: Period }) {
  const statisticsFrame = useStatisticsFrame();
  const [periodB, setPeriodB] = useState<Period>(periodA === "all" ? "7d" : "all");
  const [other, setOther] = useState<StatisticsReport | null>(null);
  useEffect(() => {
    let alive = true;
    setOther(null);
    statisticsFrame.api
      .statistics({
        ...(project ? { project } : {}),
        ...(host ? { host } : {}),
        ...(harness ? { harness } : {}),
        ...(sinceOf(periodB) ? { since: sinceOf(periodB) } : {}),
      })
      .then(r => {
        if (alive) setOther(r);
      })
      .catch(() => {
        if (alive) setOther(null);
      });
    return () => {
      alive = false;
    };
  }, [project, host, harness, periodB]);

  const byKey = (rs: SessionStatistics[]) => new Map(rs.map(s => [`${s.adapter}\u0000${s.model ?? ""}`, s]));
  const a = byKey(report.sessions);
  const b = other ? byKey(other.sessions) : new Map<string, SessionStatistics>();
  const keys = [...new Set([...a.keys(), ...b.keys()])].sort();

  return (
    <div>
      <Segmented label={tStatistics("statistics.comparison_b")} value={periodB} options={PERIOD_OPTIONS} onChange={setPeriodB} />
      <div class="stat-scroll"><table>
        <thead>
          <tr>
            <th>{tStatistics("statistics.adapter_model")}</th>
            <th>{tStatistics("statistics.sessions_ab")}</th>
            <th>{tStatistics("statistics.wall_p50")}</th>
            <th>{tStatistics("statistics.turns_session_p50")}</th>
          </tr>
        </thead>
        <tbody>
          {keys.map(key => {
            const sa = a.get(key);
            const sb = b.get(key);
            return (
              <tr key={key}>
                <td>
                  {sa?.adapter ?? sb?.adapter}
                  {(sa?.model ?? sb?.model) !== null ? ` · ${sa?.model ?? sb?.model}` : " · Modell unbelegt"}
                </td>
                <td>{formatCount(sa?.sessions ?? 0)} / {other ? formatCount(sb?.sessions ?? 0) : "…"}</td>
                <td>
                  {sa ? formatMs(sa.wallMs.p50) : "—"} / {sb ? formatMs(sb.wallMs.p50) : other ? "—" : "…"}
                </td>
                <td>
                  {sa && sa.turnsPerSession.p50 !== null ? Math.round(sa.turnsPerSession.p50).toLocaleString("de-DE") : "—"} /{" "}
                  {sb && sb.turnsPerSession.p50 !== null ? Math.round(sb.turnsPerSession.p50).toLocaleString("de-DE") : other ? "—" : "…"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
      <p class="stat-note">{tStatistics("statistics.ab_explain")}</p>
    </div>
  );
}
