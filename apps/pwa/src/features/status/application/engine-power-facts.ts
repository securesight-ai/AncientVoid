/**
 * EPIC-P95 T95.5: die Strom-Angaben einer lokalen Engine — je Fenster (5 h, 7 d) ein Eintrag, benannt nach dem
 * Rechner, der gemessen hat (AC-P95-11). Kein Wert ohne Messung: kein Rechner, kein Verlauf oder ein leeres Fenster
 * bleiben als Text stehen.
 */
import { fmtNumber } from "../../../shared/i18n/format.ts";
import { powerWindow, type PowerHost, type PowerWindow } from "../domain/engine-power.ts";
import type { ProviderFact } from "./provider-facts.ts";

type History = { stepSec: number; points: readonly (readonly [number, number, number, number])[] };

/** Verlauf des Rechners je Bereich; `at` ist der Abrufzeitpunkt. */
export type EnginePower =
  | { state: "loading" }
  | { state: "unmatched" }
  | { state: "failed"; host: PowerHost }
  | { state: "ok"; host: PowerHost; day: History; week: History; at: string };

const POWER_WINDOWS = [
  { period: "five_hour", sec: 5 * 3600, range: "day" },
  { period: "seven_day", sec: 7 * 86_400, range: "week" },
] as const;

/** Unter 95 % gemessener Zeit nennt der Text die Lücke. */
const GAP_SHARE = 0.95;

const hours = (sec: number) => fmtNumber(sec / 3600, { maximumFractionDigits: 1 });

function windowFact(base: Omit<ProviderFact, "state" | "text">, host: string, measured: PowerWindow | null): ProviderFact {
  if (!measured) return { ...base, state: "unknown", text: "status.power_unmeasured", params: { host } };
  const params = { host, watts: fmtNumber(measured.watts, { maximumFractionDigits: 0 }), kwh: fmtNumber(measured.kwh, { maximumFractionDigits: 2 }) };
  return measured.coveredSec < measured.windowSec * GAP_SHARE
    ? { ...base, state: "ok", text: "status.power_avg_gaps", params: { ...params, covered: hours(measured.coveredSec), window: hours(measured.windowSec) } }
    : { ...base, state: "ok", text: "status.power_avg", params };
}

export function enginePowerFacts(power: EnginePower, now: number): ProviderFact[] {
  const base = { field: "power", source: "status.source_hostmetrics", unit: "status.unit_power", at: power.state === "ok" ? power.at : null } as const;
  if (power.state === "loading") return [{ ...base, state: "loading", text: "status.fact_loading" }];
  if (power.state === "unmatched") return [{ ...base, state: "unknown", text: "status.power_unmatched" }];
  if (power.state === "failed") return [{ ...base, state: "unknown", text: "status.power_failed", params: { host: power.host.label } }];
  return POWER_WINDOWS.map((w) => windowFact({ ...base, period: w.period }, power.host.label, powerWindow(power[w.range], w.sec, now)));
}
