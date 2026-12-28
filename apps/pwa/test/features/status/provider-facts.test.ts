import { describe, expect, it } from "vitest";
import { byUrgency, endpointFacts, engineFacts, programFacts, providerCounts, verdictOf, withoutHub, type ProviderEntry, type ProviderFact, type Sourced, type UsageAnswer, type Verdict } from "../../../src/features/status/application/provider-facts.ts";

const NOW = Date.parse("2026-12-28T12:00:00.000Z");
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();
const ok = <T,>(value: T): Sourced<T> => ({ state: "ok", value, at: at(0) });
const usage = (utilization: number, observed: number, resets: number, extra: Partial<UsageAnswer> = {}): UsageAnswer => ({ supported: true, quota: { windows: [{ id: "five_hour", utilization, resetsAt: at(resets) }] }, observedAt: at(observed), ...extra });
const program = (over: Partial<Parameters<typeof programFacts>[0]> = {}) => programFacts({ version: "1.0", inventory: ok({ version: "2.1" }), catalog: ok({ models: [{ id: "a" }] }), usage: usage(0.2, -1, 60), now: NOW, ...over });
const fact = (facts: ProviderFact[], field: ProviderFact["field"]) => facts.find((f) => f.field === field)!;

describe("Provider-Angaben (AC-P128-5): fehlend, alt, nicht unterstützt und gemessene Null bleiben verschieden", () => {
  it("zeigt null Prozent nur bei einer gemessenen Null", () => {
    const cases: [string, UsageAnswer | undefined, string, string][] = [
      ["gemessene Null", usage(0, -1, 60), "ok", "status.quota_used"],
      ["Abruf ausgefallen", undefined, "unknown", "status.source_failed"],
      ["noch keine Messung", { supported: true, quota: null, observedAt: null }, "unknown", "status.quota_unmeasured"],
      ["kein Signal", { supported: false, quota: null, observedAt: null }, "unsupported", "status.quota_unsupported"],
      ["Fenster abgelaufen", usage(0.42, -420, -120), "stale", "status.quota_expired"],
      ["Messung alt, Fenster läuft", usage(0.42, -90, 60), "stale", "status.quota_used"],
    ];
    for (const [name, value, state, text] of cases) {
      const quota = fact(program({ usage: value }), "quota");
      expect({ state: quota.state, text: quota.text }, name).toEqual({ state, text });
      if (name !== "gemessene Null") expect(quota.params?.percent, name).not.toBe(0);
    }
    expect(fact(program({ usage: usage(0, -1, 60) }), "quota").params).toEqual({ percent: 0 });
  });

  it("nimmt das engste laufende Fenster und nicht ein abgelaufenes", () => {
    const windows = [{ id: "five_hour", utilization: 0.99, resetsAt: at(-5) }, { id: "seven_day", utilization: 0.3, resetsAt: at(600) }];
    const quota = fact(program({ usage: { supported: true, quota: { windows }, observedAt: at(-1) } }), "quota");
    expect(quota).toMatchObject({ period: "seven_day", params: { percent: 30 }, state: "ok" });
  });

  it("zeigt jedes gemeldete Fenster, das engste laufende zuerst", () => {
    const windows = [{ id: "five_hour", utilization: 0.12, resetsAt: at(60) }, { id: "seven_day", utilization: 0.4, resetsAt: at(600) }, { id: "alt", utilization: 1, resetsAt: at(-5) }];
    const facts = program({ usage: { supported: true, quota: { windows }, observedAt: at(-1) } });
    expect(facts.filter((f) => f.field === "quota").map((f) => [f.period, f.params?.percent, f.state])).toEqual([["seven_day", 40, "ok"], ["five_hour", 12, "ok"], ["alt", 100, "stale"]]);
    expect(verdictOf("program", facts)).toBe("ready");
  });

  it("meldet ein leeres Kontingent, mit Zusatzguthaben eigens benannt", () => {
    expect(verdictOf("program", program({ usage: usage(1.03, -1, 60) }))).toBe("empty");
    const paid = usage(1.03, -1, 60); paid.quota!.overageAvailable = true;
    expect(fact(program({ usage: paid }), "quota").text).toBe("status.quota_used_overage");
  });

  it("behauptet eine Anmeldung nur mit Beleg", () => {
    expect(fact(program(), "auth").state).toBe("ok");
    expect(fact(program({ usage: undefined }), "auth")).toMatchObject({ state: "unknown", at: null });
    const denied = program({ catalog: ok({ models: null, catalogError: "Anmeldung fehlgeschlagen", catalogErrorCategory: "auth" }) });
    expect(fact(denied, "auth").state).toBe("bad");
    expect(verdictOf("program", denied)).toBe("auth");
  });

  it("trennt fehlendes Programm von ausgefallener Prüfung", () => {
    expect(verdictOf("program", program({ inventory: ok({ version: null }) }))).toBe("down");
    expect(verdictOf("program", program({ inventory: { state: "failed" } }))).toBe("unchecked");
    expect(verdictOf("program", program({ inventory: ok(null) }))).toBe("unchecked");
  });

  it("macht einen bereiten Anbieter nicht alt, nur weil sein Kontingent lange nicht gemeldet wurde", () => {
    expect(verdictOf("program", program({ usage: usage(0.4, -600, -300) }))).toBe("ready");
  });

  it("liest aus HTTP 401 Erreichbarkeit, aber keine Anmeldung", () => {
    const probe = { at: at(-1), ok: true, httpStatus: 401, detail: null };
    const open = endpointFacts({ hasKey: false, models: [], probe }, NOW);
    expect(fact(open, "reach").state).toBe("ok");
    expect(verdictOf("endpoint", open)).toBe("auth");
    const keyed = endpointFacts({ hasKey: true, models: ["m"], probe }, NOW);
    expect(fact(keyed, "auth")).toMatchObject({ state: "unknown", text: "status.auth_key_untested" });
    expect(verdictOf("endpoint", endpointFacts({ hasKey: true, models: [], probe: { ...probe, at: at(-61) } }, NOW))).toBe("stale");
    expect(verdictOf("endpoint", endpointFacts({ hasKey: true, models: [], probe: null }, NOW))).toBe("unchecked");
  });

  it("hält eine Engine ohne frische Probe nicht für erreichbar", () => {
    expect(verdictOf("engine", engineFacts({ ok: true, lastSampleAt: at(0) }, NOW))).toBe("reachable");
    expect(verdictOf("engine", engineFacts({ ok: true, lastSampleAt: at(-3) }, NOW))).toBe("stale");
    expect(verdictOf("engine", engineFacts({ ok: true, lastSampleAt: null }, NOW))).toBe("unchecked");
    expect(verdictOf("engine", engineFacts({ ok: false, lastSampleAt: null }, NOW))).toBe("down");
  });

  it("ist ohne Hub-Verbindung nichts mehr aktuell", () => {
    expect(withoutHub(program()).filter((f) => f.state === "ok")).toEqual([]);
    expect(verdictOf("program", withoutHub(program()))).toBe("stale");
  });

  it("stellt Dringendes nach oben und hält sonst die Reihenfolge", () => {
    const entry = (id: string, verdict: Verdict): ProviderEntry => ({ key: id, kind: "program", id, name: id, facts: [], verdict });
    const all = [entry("a", "ready"), entry("b", "auth"), entry("c", "ready"), entry("d", "unchecked"), entry("e", "down")];
    expect(byUrgency(all).map((e) => e.id)).toEqual(["e", "b", "d", "a", "c"]);
    expect(providerCounts(all)).toEqual({ total: 5, ready: 2, check: 2, open: 1 });
  });
});
