/**
 * Test-Builder für die Eingabe der App-Fabrik `createHubApp` (EPIC-P112 T112.116).
 *
 * `HubAppDeps` verlangt jeden Dienst. Tests geben hier nur, was sie prüfen wollen; was sie nicht
 * nennen, ist ein lautes Null-Objekt (`composition/disabled/`) — nie ein stilles Auslassen.
 */
import { disabled } from "../../src/composition/disabled/unavailable.ts";
import type { HubAppDeps } from "../../src/composition/app-deps.ts";
import { SERVICE_FIELDS } from "../../src/composition/app-deps-fields.ts";

type Pflicht = Pick<HubAppDeps, "session" | "tokens" | "db" | "registry" | "auth">;

/** Was ein Test setzen darf: die Pflicht-Dienste, alles andere nach Bedarf. */
export type HubAppDepsEingabe = Partial<HubAppDeps> & Pflicht;

export function hubAppDeps(eingabe: HubAppDepsEingabe): HubAppDeps {
  const rest: Record<string, unknown> = {};
  for (const field of SERVICE_FIELDS) if (!(field in eingabe) || (eingabe as Record<string, unknown>)[field] === undefined) rest[field] = disabled(field);
  return { ...rest, ...eingabe } as HubAppDeps;
}
