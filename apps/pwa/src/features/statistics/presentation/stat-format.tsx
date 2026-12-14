import type { StatisticsDistribution } from "@ancientvoid/contracts";
import type { Period } from "../domain/state.ts";

export function formatMs(ms: number | null): string {
  if (ms === null) return "unbekannt";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 })} s`;
  const min = Math.floor(ms / 60_000);
  const sec = Math.round((ms % 60_000) / 1000);
  return `${min}:${String(sec).padStart(2, "0")} min`;
}

export function formatCount(n: number): string {
  return n.toLocaleString("de-DE");
}

/** p50/p90/p95 mit n und fehlenden Werten — Klein-n immer dazuschreiben (AC-P56-3). */
export function Distribution({ d, unit }: { d: StatisticsDistribution; unit: string }) {
  const parts = [
    `p50 ${d.p50 === null ? "—" : formatMs(d.p50)}`,
    `p90 ${d.p90 === null ? "—" : formatMs(d.p90)}`,
    `p95 ${d.p95 === null ? "—" : formatMs(d.p95)}`,
  ].join(" · ");
  return (
    <span class="stat-dist">
      {unit === "ms" ? parts : `${d.p50 === null ? "—" : formatCount(d.p50)} (p50)`}
      <small>
        {" "}n {formatCount(d.n)}
        {d.missing > 0 ? `, ${formatCount(d.missing)} fehlend` : ""}
        {d.smallSample ? ", wenige Daten" : ""}
      </small>
    </span>
  );
}

export function ratio(part: number, total: number): string {
  return total === 0 ? "—" : `${Math.round((part / total) * 100)} %`;
}

export const PERIOD_OPTIONS: readonly { value: Period; label: string }[] = [
  { value: "all", label: "Alles" },
  { value: "7d", label: "Woche" },
  { value: "30d", label: "Monat" },
];
