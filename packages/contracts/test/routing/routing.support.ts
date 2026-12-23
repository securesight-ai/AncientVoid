import { parseRoutingPolicy, type ProviderAvailability, type RoutingDecision, type RoutingEnvironment, type RoutingReasonCode, type RoutingTask } from "../../src/index.ts";

/**
 * Fixtures und Helfer der Routing-Tests (EPIC-P102, ADR-0159). Modell-Ids sind Platzhalter
 * (`fixture/…`). Die Verfügbarkeit ist hier Eingabe — T102.3 leitet sie aus Beobachtungen her.
 */

export const POLICY = parseRoutingPolicy({
  version: 1,
  providers: {
    "fixture-local": { parallelism: 1, tiers: { L: ["fixture/local"] } },
    "fixture-cloud-a": { parallelism: 2, tiers: { G: ["fixture/a-g"], S: ["fixture/a-s"] } },
    "fixture-cloud-b": { parallelism: 2, tiers: { G: ["fixture/b-g"], S: ["fixture/b-s"] } },
  },
});
export const ALLE = {
  adapters: ["fixture-local", "fixture-cloud-a", "fixture-cloud-b"],
  models: ["fixture/local", "fixture/a-g", "fixture/a-s", "fixture/b-g", "fixture/b-s"],
};
export const ENDE = "2026-12-23T18:00:00.000Z";

export const frei = (reserve: number | null = 0.5, running = 0): Extract<ProviderAvailability, { state: "free" }> => ({ state: "free", reserve, running });
export const gesperrt = (code: RoutingReasonCode, text: string, until: string | null = null): Extract<ProviderAvailability, { state: "excluded" }> => ({
  state: "excluded",
  until,
  reason: { code, text },
  reserve: null,
  running: 0,
});
export const knapp = (code: RoutingReasonCode, text: string, reserve: number | null = null): Extract<ProviderAvailability, { state: "scarce" }> => ({
  state: "scarce",
  minTier: "S",
  reason: { code, text },
  reserve,
  running: 0,
});
export const BELEGUNG: Record<string, ProviderAvailability> = { "fixture-local": frei(null), "fixture-cloud-a": frei(), "fixture-cloud-b": frei() };

export const umgebung = (overrides: Record<string, ProviderAvailability> = {}, allowlist: RoutingEnvironment["allowlist"] = ALLE): RoutingEnvironment => ({
  policy: POLICY,
  allowlist,
  availability: { ...BELEGUNG, ...overrides },
});
export const aufgabe = (task: Partial<RoutingTask> = {}): RoutingTask => ({
  class: "easy",
  risks: [],
  check: "npm run test:fast",
  skills: [],
  classOrigin: "note",
  escalations: 0,
  ...task,
});

type Geroutet = Extract<RoutingDecision, { outcome: "routed" }>;
type Blockiert = Extract<RoutingDecision, { outcome: "blocked" }>;

export function geroutet(decision: RoutingDecision): Geroutet {
  if (decision.outcome !== "routed") throw new Error(`erwartet: geroutet, erhalten: ${JSON.stringify(decision)}`);
  return decision;
}
export function blockiert(decision: RoutingDecision): Blockiert {
  if (decision.outcome !== "blocked") throw new Error(`erwartet: blocked, erhalten: ${JSON.stringify(decision)}`);
  return decision;
}
export const codes = (decision: RoutingDecision): RoutingReasonCode[] => decision.reasons.map((reason) => reason.code);
export const grundVon = (decision: RoutingDecision, model: string) => decision.excluded.find((entry) => entry.candidate.model === model)?.reason;

/** Friert einen Wert samt aller Teile ein — ein Test gegen stille Änderungen an der Eingabe. */
export function einfrieren(wert: unknown): void {
  if (typeof wert !== "object" || wert === null || Object.isFrozen(wert)) return;
  Object.freeze(wert);
  for (const teil of Object.values(wert as Record<string, unknown>)) einfrieren(teil);
}
