import { z } from "zod";
import { RoutingReason } from "./decision.ts";
import { RoutingPolicy } from "./policy.ts";
import { RoutingTier } from "./task.ts";

/**
 * EPIC-P102 (ADR-0159): die Umgebung, in der `routeTask` entscheidet — Policy, Rahmen-Allowlist
 * des Laufs und die Verfügbarkeit je Anbieter. Die Verfügbarkeit entsteht aus Beobachtungen
 * (Kontingent, Halogen, Messserien-Sperre, Parallelität); ein fehlender Eintrag gilt als
 * unbekannt und nie als frei.
 */

/** Restreserve und Auslastung eines Anbieters, unabhängig von seinem Zustand. */
const PROVIDER_LOAD = {
  /** Restreserve 0–1; null = unbekannt und zählt bei der Reihenfolge weniger, nie als „frei“. */
  reserve: z.number().min(0).max(1).nullable(),
  /** Laufende Dispatches des Anbieters. */
  running: z.number().int().nonnegative(),
} as const;

export const ProviderAvailability = z.discriminatedUnion("state", [
  /** Nimmt Aufgaben jeder Stufe an. */
  z.object({ state: z.literal("free"), ...PROVIDER_LOAD }).strict(),
  /** Knapp (≥ 70 % verbraucht, unbekannt oder veraltet): nur noch Stufen ab `minTier` — die Reserve bleibt Planung und Review. */
  z.object({ state: z.literal("scarce"), minTier: RoutingTier, reason: RoutingReason, ...PROVIDER_LOAD }).strict(),
  /** Nimmt nichts mehr an: bis `until` (ISO-8601; null = keine Zeit gemeldet oder keine Frist). */
  z.object({ state: z.literal("excluded"), until: z.string().min(1).nullable(), reason: RoutingReason, ...PROVIDER_LOAD }).strict(),
]);
export type ProviderAvailability = z.infer<typeof ProviderAvailability>;

/**
 * Rahmen-Allowlist eines Laufs (Swarm-Frame, Loop). Eine leere Liste erlaubt nichts — die
 * Entscheidung ist dann `blocked` mit Grund. Voreinstellungen übersetzt der Aufrufer.
 */
export const RoutingAllowlist = z
  .object({
    adapters: z.array(z.string().min(1).max(64)).max(16),
    models: z.array(z.string().min(1).max(120)).max(64),
  })
  .strict();
export type RoutingAllowlist = z.infer<typeof RoutingAllowlist>;

export const RoutingEnvironment = z
  .object({
    policy: RoutingPolicy,
    allowlist: RoutingAllowlist,
    /** Je Adapter-Id; fehlt ein Adapter, ist seine Verfügbarkeit unbekannt. */
    availability: z.record(z.string(), ProviderAvailability),
  })
  .strict();
export type RoutingEnvironment = z.infer<typeof RoutingEnvironment>;
