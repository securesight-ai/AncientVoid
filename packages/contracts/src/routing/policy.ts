import { z } from "zod";
import { ROUTING_TIERS, type RoutingTier } from "./task.ts";

/**
 * EPIC-P102 (ADR-0159): die Routing-Policy — Stufen je Anbieter, Schwellen und Parallelität.
 * Sie ist die einzige Stelle, an der Modellnamen stehen (AC-P102-1): Katalog ∩ Allowlist,
 * gepflegt als Datei, nicht im Code.
 */

/**
 * Schwellen der Verfügbarkeit (§3.4): Ab `quotaScarceAt` nimmt ein Anbieter nur noch Stufe S an,
 * ab `quotaExhaustedAt` ist er bis zum Reset ausgeschlossen, und ein Stand älter als
 * `quotaStaleAfterMin` gilt als unbekannt.
 */
export const RoutingThresholds = z
  .object({
    quotaScarceAt: z.number().min(0).max(1),
    quotaExhaustedAt: z.number().min(0).max(1),
    quotaStaleAfterMin: z.number().int().positive().max(1440),
  })
  .strict();
export type RoutingThresholds = z.infer<typeof RoutingThresholds>;

/** Die Schwellen des Epics — als Policy-Vorgabe, nicht als Code. */
export const ROUTING_DEFAULT_THRESHOLDS: RoutingThresholds = { quotaScarceAt: 0.7, quotaExhaustedAt: 0.95, quotaStaleAfterMin: 30 };

const AdapterId = z.string().min(1).max(64);
const ModelId = z.string().trim().min(1).max(120);
const ModelList = z.array(ModelId).max(8);

/** Modelle je Stufe; eine fehlende Stufe ist leer. */
const TierModels = z.object({ L: ModelList.default([]), G: ModelList.default([]), S: ModelList.default([]) }).strict();

export const RoutingProvider = z
  .object({
    /** Gleichzeitige Dispatches des Anbieters; 1 ist die Vorgabe, bis Messungen mehr belegen. */
    parallelism: z.number().int().min(1).max(8).default(1),
    tiers: TierModels,
  })
  .strict();
export type RoutingProvider = z.infer<typeof RoutingProvider>;

export const ROUTING_POLICY_ERROR_CODES = ["invalid_shape", "threshold_order", "empty_policy", "duplicate_model"] as const;
export type RoutingPolicyErrorCode = (typeof ROUTING_POLICY_ERROR_CODES)[number];

export const RoutingPolicy = z
  .object({
    version: z.literal(1),
    thresholds: RoutingThresholds.default(ROUTING_DEFAULT_THRESHOLDS),
    /** Je Adapter-Id (`Adapter.id`): Modelle je Stufe. */
    providers: z.record(AdapterId, RoutingProvider),
  })
  .strict()
  .superRefine((policy, ctx) => {
    const { thresholds, providers } = policy;
    if (thresholds.quotaScarceAt >= thresholds.quotaExhaustedAt) {
      ctx.addIssue({
        code: "custom",
        message: "quotaScarceAt muss unter quotaExhaustedAt liegen — sonst bleibt keine Reserve für Stufe S",
        path: ["thresholds"],
        params: { code: "threshold_order" },
      });
    }
    const anbieter = Object.entries(providers);
    if (anbieter.length === 0 || anbieter.every(([, provider]) => ROUTING_TIERS.every((tier) => provider.tiers[tier].length === 0))) {
      ctx.addIssue({
        code: "custom",
        message: "mindestens ein Anbieter muss ein Modell in einer Stufe nennen",
        path: ["providers"],
        params: { code: "empty_policy" },
      });
    }
    for (const [adapter, provider] of anbieter) {
      // Ein Modell hat je Anbieter genau eine Stufe — stünde es in zweien, wäre unklar, was es kann.
      const stufeVon = new Map<string, RoutingTier>();
      for (const tier of ROUTING_TIERS) {
        for (const model of provider.tiers[tier]) {
          const erste = stufeVon.get(model);
          if (erste !== undefined) {
            ctx.addIssue({
              code: "custom",
              message: `Modell ${model} steht in Stufe ${erste} und in Stufe ${tier}`,
              path: ["providers", adapter],
              params: { code: "duplicate_model" },
            });
          } else stufeVon.set(model, tier);
        }
      }
    }
  });
export type RoutingPolicy = z.infer<typeof RoutingPolicy>;

/** Eine abgelehnte Policy: benannter Fehler mit stabilem Code; `issues` nennt die Fundstellen in Worten. */
export class RoutingPolicyError extends Error {
  readonly code: RoutingPolicyErrorCode;
  readonly issues: readonly string[];
  constructor(code: RoutingPolicyErrorCode, issues: readonly string[]) {
    super(`Routing-Policy ungültig (${code}): ${issues.join("; ")}`);
    this.name = "RoutingPolicyError";
    this.code = code;
    this.issues = issues;
  }
}

function regelCode(issue: { code: string; params?: unknown }): RoutingPolicyErrorCode | null {
  if (issue.code !== "custom" || typeof issue.params !== "object" || issue.params === null) return null;
  const code: unknown = (issue.params as Record<string, unknown>)["code"];
  return typeof code === "string" && (ROUTING_POLICY_ERROR_CODES as readonly string[]).includes(code) ? (code as RoutingPolicyErrorCode) : null;
}

function fundstelle(issue: { path: PropertyKey[]; message: string }): string {
  const where = issue.path.map(String).join(".");
  return where ? `${where}: ${issue.message}` : issue.message;
}

/**
 * Liest eine Policy aus Datei oder Netz. Eine ungültige Form wirft `RoutingPolicyError`:
 * `code` nennt die verletzte Regel (strukturelle Fehler heißen `invalid_shape`), `issues` die Stellen.
 */
export function parseRoutingPolicy(raw: unknown): RoutingPolicy {
  const parsed = RoutingPolicy.safeParse(raw);
  if (parsed.success) return parsed.data;
  const structural = parsed.error.issues.some((issue) => issue.code !== "custom");
  const code = structural ? "invalid_shape" : (parsed.error.issues.map(regelCode).find((code) => code !== null) ?? "invalid_shape");
  throw new RoutingPolicyError(code, parsed.error.issues.map(fundstelle));
}
