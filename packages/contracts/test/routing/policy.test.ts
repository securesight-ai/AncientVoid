import { describe, expect, it } from "vitest";
import { ROUTING_DEFAULT_THRESHOLDS, parseRoutingPolicy, RoutingPolicy, RoutingPolicyError, type RoutingPolicyErrorCode } from "../../src/index.ts";

/**
 * EPIC-P102 T102.1 (ADR-0159): Policy-Schema. Die Policy ist die einzige Stelle, an der
 * Modellnamen stehen (AC-P102-1); eine falsche Form wird mit benanntem Fehler abgelehnt,
 * nie still berichtigt. Modell-Ids in den Fixtures sind Platzhalter (`fixture/…`).
 */

const MINIMAL = { version: 1, providers: { "fixture-local": { tiers: { L: ["fixture/local"] } } } };
const provider = (entry: Record<string, unknown>) => ({ version: 1, providers: { "fixture-local": entry } });

const ABGELEHNT: { name: string; raw: unknown; code: RoutingPolicyErrorCode; fundstelle: string }[] = [
  { name: "kein Objekt", raw: null, code: "invalid_shape", fundstelle: "" },
  { name: "leeres Objekt", raw: {}, code: "invalid_shape", fundstelle: "version" },
  { name: "unbekannte Version", raw: { ...MINIMAL, version: 2 }, code: "invalid_shape", fundstelle: "version" },
  { name: "unbekanntes Feld", raw: { ...MINIMAL, modus: "auto" }, code: "invalid_shape", fundstelle: "modus" },
  { name: "Parallelität 0", raw: provider({ parallelism: 0, tiers: { L: ["fixture/local"] } }), code: "invalid_shape", fundstelle: "providers.fixture-local.parallelism" },
  { name: "leere Modell-Id", raw: provider({ tiers: { L: ["  "] } }), code: "invalid_shape", fundstelle: "providers.fixture-local.tiers.L.0" },
  { name: "unbekannte Stufe", raw: provider({ tiers: { X: ["fixture/x"] } }), code: "invalid_shape", fundstelle: "tiers" },
  { name: "Schwelle über 100 %", raw: { ...MINIMAL, thresholds: { quotaScarceAt: 1.2 } }, code: "invalid_shape", fundstelle: "thresholds.quotaScarceAt" },
  { name: "Anbieter ohne Stufen", raw: { version: 1, providers: { "fixture-cloud": {} } }, code: "invalid_shape", fundstelle: "providers.fixture-cloud.tiers" },
  { name: "Anbieter ohne Modell", raw: { version: 1, providers: { "fixture-cloud": { tiers: {} } } }, code: "empty_policy", fundstelle: "providers" },
  { name: "Policy ohne Anbieter", raw: { version: 1, providers: {} }, code: "empty_policy", fundstelle: "providers" },
  {
    name: "knapp-Schwelle nicht unter der Ausgrenzung",
    raw: { ...MINIMAL, thresholds: { quotaScarceAt: 0.95, quotaExhaustedAt: 0.7, quotaStaleAfterMin: 30 } },
    code: "threshold_order",
    fundstelle: "thresholds",
  },
  { name: "dieselbe Modell-Id in zwei Stufen", raw: provider({ tiers: { G: ["fixture/x"], S: ["fixture/x"] } }), code: "duplicate_model", fundstelle: "providers.fixture-local" },
];

function abgelehnt(raw: unknown): RoutingPolicyError {
  try {
    parseRoutingPolicy(raw);
  } catch (error) {
    if (error instanceof RoutingPolicyError) return error;
    throw new Error(`kein RoutingPolicyError, sondern ${String(error)}`, { cause: error });
  }
  throw new Error("Policy wurde angenommen");
}

describe("Routing-Policy (EPIC-P102 T102.1, ADR-0159)", () => {
  it("liest eine gültige Policy und ergänzt Schwellen, Parallelität und fehlende Stufe", () => {
    expect(parseRoutingPolicy(MINIMAL)).toEqual({
      version: 1,
      thresholds: ROUTING_DEFAULT_THRESHOLDS,
      providers: { "fixture-local": { parallelism: 1, tiers: { L: ["fixture/local"], G: [], S: [] } } },
    });
    // Die Schwellen des Epics (§3.4) sind Daten der Policy, nicht Code.
    expect(ROUTING_DEFAULT_THRESHOLDS).toEqual({ quotaScarceAt: 0.7, quotaExhaustedAt: 0.95, quotaStaleAfterMin: 30 });
  });

  it("übernimmt eigene Schwellen und Parallelität unverändert", () => {
    const policy = parseRoutingPolicy({
      version: 1,
      thresholds: { quotaScarceAt: 0.6, quotaExhaustedAt: 0.9, quotaStaleAfterMin: 15 },
      providers: { "fixture-cloud": { parallelism: 3, tiers: { G: ["fixture/cloud-g"], S: ["fixture/cloud-s"] } } },
    });
    expect(policy.thresholds).toEqual({ quotaScarceAt: 0.6, quotaExhaustedAt: 0.9, quotaStaleAfterMin: 15 });
    expect(policy.providers["fixture-cloud"]).toEqual({ parallelism: 3, tiers: { L: [], G: ["fixture/cloud-g"], S: ["fixture/cloud-s"] } });
  });

  it.each(ABGELEHNT)("lehnt ab: $name ($code)", ({ raw, code, fundstelle }) => {
    const error = abgelehnt(raw);
    expect(error).toBeInstanceOf(RoutingPolicyError);
    expect(error.name).toBe("RoutingPolicyError");
    expect(error.code).toBe(code);
    // Die Fundstelle steht in Worten im Fehler — wer die Datei pflegt, findet die Zeile.
    expect(error.issues.length).toBeGreaterThan(0);
    if (fundstelle) expect(error.issues.some((issue) => issue.includes(fundstelle)), error.issues.join(" | ")).toBe(true);
    expect(error.message).toContain(`Routing-Policy ungültig (${code})`);
    // Auch das Schema allein lehnt ab — ein direktes `.parse` umgeht die Regeln nicht.
    expect(RoutingPolicy.safeParse(raw).success).toBe(false);
  });

  it("strukturelle Fehler heißen invalid_shape, auch wenn zusätzlich eine Regel verletzt ist", () => {
    const error = abgelehnt(provider({ parallelism: 0, tiers: { G: ["fixture/x"], S: ["fixture/x"] } }));
    expect(error.code).toBe("invalid_shape");
    expect(error.issues.join(" | ")).toContain("parallelism");
  });
});
