import type { HubDatabase, TokenService } from "@ancientvoid/core";
import { createFleetFeature, type FleetApi, type FleetFeature } from "../features/fleet/index.ts";
import { FleetStore } from "../features/fleet/infrastructure/fleet-store.ts";

export interface WireFleetInput {
  db: HubDatabase;
  tokens: TokenService;
  /** Ein mitgegebener Store (Tests injizieren `fleet` in createHubApp) wird gewrappt statt neu gebaut. */
  api?: FleetApi;
}

/** Composition Root: bindet den Store an DB und identity (identity liegt noch in core, #819). */
export function wireFleet(input: WireFleetInput): FleetFeature {
  return createFleetFeature({ api: input.api ?? new FleetStore(input.db, input.tokens) });
}
