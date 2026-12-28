/**
 * Test-Builder für die Eingabe der App-Fabrik `createHubApp` (EPIC-P112 T112.116, T112.134).
 *
 * `HubAppDeps` verlangt jede Leitung. Tests geben hier nur, was sie prüfen wollen; was sie nicht
 * nennen, ist ein lautes Null-Objekt (`composition/disabled/`) bzw. der Wert, der für jeden Leser
 * dieselbe Bedeutung hat wie früher das fehlende Feld — nie ein stilles Auslassen.
 */
import { DEFAULT_HOST_ID } from "@ancientvoid/contracts";
import { disabled } from "../../src/composition/disabled/unavailable.ts";
import { wireDiagnostics } from "../../src/composition/diagnostics.ts";
import { wireFleet } from "../../src/composition/fleet.ts";
import { LoopRegistry } from "../../src/features/loops/application/registry.ts";
import { sessionAuthFrom } from "../../src/shared/session/index.ts";
import type { HubAppDeps } from "../../src/composition/app-deps.ts";
import { SERVICE_FIELDS } from "../../src/composition/app-deps-fields.ts";

type Pflicht = Pick<HubAppDeps, "session" | "tokens" | "db" | "registry" | "auth">;

/** Was ein Test setzen darf: die Pflicht-Dienste, alles andere nach Bedarf. */
export type HubAppDepsEingabe = Partial<HubAppDeps> & Pflicht;

export function hubAppDeps(eingabe: HubAppDepsEingabe): HubAppDeps {
  const gegeben = eingabe as Record<string, unknown>;
  // Was früher die Fabrik aus einem fehlenden Feld gebildet hat (T112.134).
  const rest: Record<string, unknown> = {
    forgeTokens: {}, projectRoots: [], projectIgnore: [], terminals: [], actions: [], automationActions: eingabe.actions ?? [], workerRunnerKind: "process",
    discoverySources: [], hostId: DEFAULT_HOST_ID, hostMetricsMergePeers: true,
    sessionAuth: sessionAuthFrom(eingabe.auth.tokens), diagnostics: wireDiagnostics(eingabe.db),
    fleet: wireFleet({ db: eingabe.db, tokens: eingabe.tokens }).api, loops: new LoopRegistry(), startedAt: Date.now(),
  };
  for (const field of SERVICE_FIELDS) if (!(field in gegeben) || gegeben[field] === undefined) rest[field] = disabled(field);
  return { ...rest, ...eingabe } as HubAppDeps;
}
