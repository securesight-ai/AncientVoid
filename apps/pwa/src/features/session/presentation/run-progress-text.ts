/** Die Zeilen zu Laufzeit, Schätzung und Kontingent; Messung in `domain/run-progress.ts`. */
import { planCounts, providerQuotaResetTime, type RunEstimate, type SessionPlan, type UsageQuota } from "@ancientvoid/contracts";
import { fmtTime, fmtDateTime, fmtNumber } from "../../../shared/i18n/format.ts";
import { contextLevel } from "../domain/run-stats.ts";
import type { RunProgress } from "../domain/run-progress.ts";
import type { SessionEvent } from "../domain/session-event.ts";
import { compactTokens } from "./run-stats-text.ts";
import { tSession } from "../i18n.ts";

export function formatMinutes(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return "< 1 min";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/**
 * T21.3: the hub's estimate from measured turns of the same adapter/model, as one honest sentence.
 * Never a number without data (R9.7): too few finished turns say so, an overrun says "länger als üblich".
 */
export function estimateText(est: RunEstimate | null, elapsedMs: number): string | null {
  if (!est || est.state === "no-data") return null;
  if (est.state === "too-few" || est.medianMs === null || est.p80Ms === null) return tSession("session.estimate_too_few", { n: est.n });
  const basis = tSession(
    est.basis === "session" ? "session.estimate_basis_session" : est.basis === "adapter" ? "session.estimate_basis_adapter" : "session.estimate_basis_model",
    { n: est.n },
  );
  if (elapsedMs > est.p80Ms) return tSession("session.estimate_overrun", { p80: formatMinutes(est.p80Ms), basis });
  const remaining = Math.max(0, est.medianMs - elapsedMs);
  return tSession("session.estimate_left", { left: formatMinutes(remaining), median: formatMinutes(est.medianMs), p80: formatMinutes(est.p80Ms), basis });
}

const WINDOW_LABELS: Record<string, string> = { five_hour: "5h", seven_day: "7d" };

export interface QuotaSummary {
  text: string;
  /** Kurzform ohne Reset-Zeit — für die Zusammenfassungszeile. */
  short: string;
  level: "ok" | "warn" | "err" | "none";
  /** Ausführlicher Text als Tooltip, wenn `text` bewusst kurz bleibt. */
  hint?: string;
}

/**
 * What is left of the provider's quota, tightest window first. Sources, in
 * order: the adapter's own usage report (ADR-0004), else the provider's
 * limit error in this session (ADR-0015). Nothing known is said as such.
 */
export function quotaSummary(
  usage: { supported: boolean; quota: UsageQuota | null } | null,
  events: readonly SessionEvent[],
  cost: SessionCost | null = null,
): QuotaSummary {
  const quota: UsageQuota | null = usage?.supported ? usage.quota : null;
  if (quota && quota.windows.length > 0) {
    const windows = [...quota.windows].sort((a, b) => b.utilization - a.utilization);
    const each = windows.map((w) => ({
      window: WINDOW_LABELS[w.id] ?? w.id,
      left: Math.max(0, Math.round((1 - w.utilization) * 100)),
      reset: fmtTime(w.resetsAt),
    }));
    const worst = windows[0]!.utilization;
    return {
      text: each.map((w) => tSession("session.quota_window", w)).join(" · "),
      short: each.map((w) => tSession("session.quota_window_short", w)).join(" · "),
      level: worst >= 1 ? "err" : worst >= 0.9 ? "warn" : "ok",
    };
  }
  const limit = [...events].reverse().find((e) => {
    const p = e.payload as { kind?: unknown; category?: unknown };
    return p.kind === "provider.error" && p.category === "quota";
  });
  if (limit) {
    const p = limit.payload as { window?: unknown; resetAt?: unknown; raw?: unknown };
    const window = typeof p.window === "string" ? p.window : "Kontingent";
    const resetTime = typeof p.raw === "string" ? providerQuotaResetTime(p.raw) : null;
    const resetAt = resetTime !== null ? fmtDateTime(resetTime) : typeof p.resetAt === "string" ? p.resetAt : "";
    // BUG-0375: Ist die Zone des Providers unbekannt, bleibt seine rohe Uhrzeit — als solche gekennzeichnet.
    const free = resetTime !== null ? tSession("session.quota_free_from", { resetAt }) : resetAt ? tSession("session.quota_free_from_unzoned", { resetAt }) : "";
    return {
      text: `${tSession("session.quota_exhausted_short", { window })}${free ? ` · ${free}` : ""}`,
      short: tSession("session.quota_exhausted_short", { window }),
      level: "err",
    };
  }
  // Token-Abrechnung statt Abo-Kontingent (DeepSeek u. a.): die Sitzungskosten stehen im selben Platz wie
  // sonst die Prozentanzeige — kurz, ohne Fenster. Nur, wenn der Adapter wirklich Kosten gemeldet hat.
  if (cost && cost.usd > 0) {
    const approx = cost.estimated ? "≈ " : "";
    const two = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
    const shown = cost.usd < 0.01 ? `< ${fmtNumber(0.01, two)}` : `${approx}${fmtNumber(cost.usd, two)}`;
    const short = tSession("session.cost_short", { cost: shown });
    return {
      text: short,
      short,
      hint: tSession("session.cost_session", { cost: `${approx}${fmtNumber(cost.usd, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}` }),
      level: "ok",
    };
  }
  return { text: tSession("session.quota_none"), short: "", level: "none" };
}

/** Kosten dieser Sitzung in USD; `estimated`: aus Token und Preisliste des Adapters, nicht vom Provider gemeldet. */
export interface SessionCost {
  usd: number;
  estimated: boolean;
}
