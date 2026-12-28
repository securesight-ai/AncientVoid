import { describe, expect, it } from "vitest";
import { engineHost, powerWindow } from "../../../src/features/status/domain/engine-power.ts";
import { enginePowerFacts } from "../../../src/features/status/application/engine-power-facts.ts";
import { accountFacts, engineFacts } from "../../../src/features/status/application/provider-facts.ts";

const NOW = Date.parse("2026-12-28T12:00:00.000Z");
const HOSTS = [
  { id: "omarchy", label: "omarchy", kind: "hub" },
  { id: "evox2", label: "evox2", kind: "peer" },
];
/** Schritte von `stepSec` rückwärts ab jetzt, jeder mit `watts`. */
const series = (count: number, stepSec: number, watts: number) => ({
  stepSec,
  points: Array.from({ length: count }, (_, i) => [NOW - i * stepSec * 1000, watts, watts, watts] as [number, number, number, number]),
});

describe("EPIC-P95 T95.5: Strom lokaler Engines (AC-P95-5, AC-P95-11)", () => {
  it("ordnet die Engine dem Rechner aus ihrer Adresse zu, Loopback dem Hub, nackte IPs keinem", () => {
    expect(engineHost("http://evox2-securesight.netbird.selfhosted:8100", HOSTS)?.id).toBe("evox2");
    expect(engineHost("http://127.0.0.1:8080/v1", HOSTS)?.id).toBe("omarchy");
    expect(engineHost("http://100.65.133.28:8100", HOSTS)).toBeNull();
    expect(engineHost("http://gpubox.lan:8080", HOSTS)).toBeNull();
    expect(engineHost(null, HOSTS)).toBeNull();
  });

  it("mittelt nur gemessene Schritte und nennt die gemessene Zeit; Lücken sind keine Nullen", () => {
    // 5-h-Fenster, aber nur 2 h gemessen (24 Schritte à 5 min) mit 100 W.
    const w = powerWindow(series(24, 300, 100), 5 * 3600, NOW)!;
    expect(w.watts).toBe(100);
    expect(w.coveredSec).toBe(2 * 3600);
    expect(w.kwh).toBeCloseTo(0.2, 5);
    expect(powerWindow({ stepSec: 300, points: [] }, 5 * 3600, NOW)).toBeNull();
  });

  it("benennt den messenden Rechner und die Lücke im Text", () => {
    const facts = enginePowerFacts({ state: "ok", host: HOSTS[1]!, day: series(24, 300, 100), week: series(2016, 300, 50), at: new Date(NOW).toISOString() }, NOW);
    expect(facts.map((f) => [f.period, f.text, f.params?.host])).toEqual([
      ["five_hour", "status.power_avg_gaps", "evox2"],
      ["seven_day", "status.power_avg", "evox2"],
    ]);
  });

  it("ohne zugeordneten Rechner kein geborgter Wert, ohne Verlauf kein erfundener", () => {
    expect(enginePowerFacts({ state: "unmatched" }, NOW)).toMatchObject([{ field: "power", state: "unknown", text: "status.power_unmatched" }]);
    expect(enginePowerFacts({ state: "failed", host: HOSTS[1]! }, NOW)).toMatchObject([{ state: "unknown", text: "status.power_failed" }]);
    const empty = enginePowerFacts({ state: "ok", host: HOSTS[1]!, day: { stepSec: 300, points: [] }, week: { stepSec: 300, points: [] }, at: new Date(NOW).toISOString() }, NOW);
    expect(empty.every((f) => f.state === "unknown" && f.text === "status.power_unmeasured")).toBe(true);
  });

  it("die Engine-Karte zeigt den Strom statt „lokal, ohne Kontingent“", () => {
    const facts = engineFacts({ ok: true, lastSampleAt: new Date(NOW).toISOString() }, NOW, enginePowerFacts({ state: "unmatched" }, NOW));
    expect(facts.map((f) => f.field)).toEqual(["reach", "auth", "models", "power"]);
  });
});

describe("EPIC-P95 T95.2/T95.4: Anbieterkonto als Karte", () => {
  const at = new Date(NOW).toISOString();
  const base = { observedAt: at, error: null, windows: [], balances: [], available: null };

  it("zeigt Guthaben oder Fenster und bei Ausfall ohne Stand keinen Wert", () => {
    const money = accountFacts({ ...base, balances: [{ currency: "USD", total: "10.00" }], available: true }, NOW);
    expect(money.map((f) => [f.field, f.state, f.text])).toEqual([["reach", "ok", "status.reach_account"], ["quota", "ok", "status.balance"]]);
    const plan = accountFacts({ ...base, windows: [{ id: "five_hour", utilization: 0.06, resetsAt: new Date(NOW + 3_600_000).toISOString() }] }, NOW);
    expect(plan[1]).toMatchObject({ period: "five_hour", params: { percent: 6 }, source: "status.source_account" });
    const down = accountFacts({ ...base, observedAt: null, error: "Anbieter nicht erreichbar" }, NOW);
    expect(down.map((f) => [f.field, f.state])).toEqual([["reach", "bad"], ["quota", "unknown"]]);
  });
});
