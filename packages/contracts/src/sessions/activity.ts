import { z } from "zod";

export const EXTERNAL_ACTIVITY_TTL_MS = 90_000;
export const ACTIVITY_HEARTBEAT_MS = 20_000;
export type QueueDeliveryState = "unknown";

/** ADR-0076 (BUG-0155 T2): strukturierter Aktivitätsbericht eines Adapters
 * oder registrierten Jobs — nie aus Assistant-Text geschlossen. Das Register
 * selbst (Storage-Typ `SessionActivity`, ADR-0074) lebt im Hub. */
export const ActivityReport = z.object({
  id: z.string().min(1).max(200),
  kind: z.enum(["tool", "agent", "job"]),
  state: z.enum(["running", "completed", "failed"]),
  label: z.string().max(160).optional(),
});
export type ActivityReport = z.infer<typeof ActivityReport>;

/**
 * ADR-0164 (EPIC-P123 T123.8): Zugang einer Session, nur für Meldungen ihrer eigenen Arbeit. Der Hub stellt
 * ihn beim Start des Arbeitsprozesses aus und reicht ihn als `ACTIVITY_TOKEN_ENV` — gespeichert ist nur der
 * Hash, das Label nennt die Session. `hubctl activity` nimmt ihn, wenn `ANCIENTVOID_TOKEN` fehlt.
 */
export const REPORTER_TOKEN_PREFIX = "reporter:";
export const ACTIVITY_TOKEN_ENV = "ANCIENTVOID_ACTIVITY_TOKEN";
/** ADR-0174: die Adresse des Hubs, der den Zugang ausgestellt hat — sonst meldete hubctl an den Standard-Port. */
export const HUB_URL_ENV = "ANCIENTVOID_URL";

/** Der Melder meldet per POST Arbeit, Plan, Zugangswunsch und Checkpoint (ADR-0174) seiner eigenen Session und fragt für sie nach Orten in der Nähe (ADR-0193). Sonst liest er nichts und tut nichts. */
export function reporterTokenAllows(label: string, method: string, path: string): boolean {
  if (!label.startsWith(REPORTER_TOKEN_PREFIX) || method !== "POST") return false;
  const bare = path.split("?")[0] ?? path;
  const own = `/api/sessions/${label.slice(REPORTER_TOKEN_PREFIX.length)}/`;
  return bare === `${own}activity` || bare === `${own}plan` || bare === `${own}checkpoint` || bare === `${own}access-proposal` || bare === `${own}nearby`;
}
