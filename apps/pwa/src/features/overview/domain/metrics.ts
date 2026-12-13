/** Kopie aus shared/metrics.ts (EPIC-P112 T112.66) — nur cost/tokens für Übersicht. */

type MetricQuality = "unknown" | "partial" | "estimated" | "native";

export interface MetricSession {
  costUsd: number;
  tokensEst: number;
  metrics?: {
    cost: MetricQuality;
    tokens: MetricQuality;
    counters: { turns: number; costTurns: number; tokenTurns: number };
  };
}

export interface MetricView {
  text: string;
  quality: MetricQuality;
  hint: string;
}

export function metricView(
  record: MetricSession,
  which: "cost" | "tokens",
  format: (n: number) => string,
  legacyReal: boolean,
): MetricView {
  const m = record.metrics;
  const quality: MetricQuality = m ? m[which] : legacyReal ? "native" : "unknown";
  const value = which === "cost" ? record.costUsd : record.tokensEst;
  const turns = m?.counters.turns ?? 0;
  const withValue = which === "cost" ? (m?.counters.costTurns ?? 0) : (m?.counters.tokenTurns ?? 0);
  switch (quality) {
    case "unknown":
      return { text: "nicht gemeldet", quality, hint: "Der Harness meldet diesen Wert nicht — das ist keine 0." };
    case "partial":
      return { text: `mind. ${format(value)}`, quality, hint: `Nur ${withValue} von ${turns} Zügen haben einen Wert gemeldet.` };
    case "estimated":
      return { text: `≈ ${format(value)}`, quality, hint: "Geschätzt (Preistabelle bzw. Näherung), nicht vom Anbieter gemeldet." };
    case "native":
      return { text: format(value), quality, hint: "Vom Anbieter gemeldet." };
  }
}

export function totalCostText(sessions: MetricSession[], format: (n: number) => string): string {
  const sum = sessions.reduce((s, r) => s + r.costUsd, 0);
  const complete = sessions.length > 0 && sessions.every((r) => r.metrics?.cost === "native");
  if (sessions.length === 0) return format(0);
  if (sum === 0 && !complete) return "nicht gemeldet";
  return complete ? format(sum) : `mind. ${format(sum)}`;
}
