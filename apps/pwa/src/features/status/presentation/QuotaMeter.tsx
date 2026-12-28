/**
 * EPIC-P95 T95.3 (AC-P95-1/2): ein Kontingentfenster auf einen Blick — Balken für den Verbrauch, darunter der Rest
 * und der genaue Neustart des Fensters, absolut mit Zeitzone und relativ („neu ab 28.12., 23:00 MEZ, in 2 h 5 min“).
 * Der Balken wiederholt nur, was im Text steht; ein abgelaufenes Fenster zeigt keinen Balken, weil sein Stand nicht
 * mehr gilt.
 */
import { fmtDateTime } from "../../../shared/i18n/format.ts";
import type { ProviderFact } from "../application/provider-facts.ts";
import { tStatus } from "../i18n.ts";

/** Zeit bis zum Neustart, grob genug zum Lesen: Minuten, Stunden mit Minuten, Tage mit Stunden. */
function resetIn(until: number, now: number): string {
  const minutes = Math.max(1, Math.ceil((until - now) / 60_000));
  if (minutes < 60) return tStatus("status.reset_in_minutes", { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return tStatus("status.reset_in_hours", { h: hours, m: minutes % 60 });
  return tStatus("status.reset_in_days", { d: Math.floor(hours / 24), h: hours % 24 });
}

const resetStamp = (iso: string) =>
  fmtDateTime(iso, { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });

export function QuotaMeter({ fact, now }: { fact: ProviderFact; now: number }) {
  const percent = typeof fact.params?.percent === "number" ? fact.params.percent : null;
  if (fact.field !== "quota" || percent === null || !fact.until) return null;
  const until = Date.parse(fact.until);
  if (!(until > now)) return null;
  return (
    <div class="quota-meter" data-testid="quota-meter" data-state={fact.state}>
      <div class="quota-bar" role="presentation"><span style={{ width: `${Math.min(100, percent)}%` }} /></div>
      <div class="quota-meter-text dim">
        <span data-testid="quota-rest">{tStatus("status.quota_rest", { percent: Math.max(0, 100 - percent) })}</span>
        <span data-testid="quota-reset">{tStatus("status.quota_reset", { when: resetStamp(fact.until), in: resetIn(until, now) })}</span>
      </div>
    </div>
  );
}
