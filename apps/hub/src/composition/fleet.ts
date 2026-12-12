import type { HubDatabase } from "./db.ts";
import { createFleetFeature, type FleetApi, type FleetFeature } from "../features/fleet/index.ts";
import { FleetStore } from "../features/fleet/infrastructure/fleet-store.ts";
import { httpJson } from "../features/fleet/infrastructure/http-json.ts";
import type { TokenServiceApi } from "../features/identity/application/api.ts";

export interface WireFleetInput {
  db: HubDatabase;
  tokens: TokenServiceApi;
  /** Ein mitgegebener Store (Tests injizieren `fleet` in createHubApp) wird gewrappt statt neu gebaut. */
  api?: FleetApi;
}

/** Composition Root: bindet den Store an DB und identity (identity liegt noch in core, #819). */
export function wireFleet(input: WireFleetInput): FleetFeature {
  return createFleetFeature({ api: input.api ?? new FleetStore(input.db, input.tokens), httpJson });
}
