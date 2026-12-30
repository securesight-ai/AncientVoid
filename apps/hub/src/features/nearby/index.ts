/** Orte in der Nähe (ADR-0193): Standort je Gespräch, Orte mit echtem Fußweg, Text für den Agenten. */
import { Nearby } from "./application/nearby.ts";
import { nominatimArea, nominatimReverse, photonAddress, photonArea, photonStreet } from "./infrastructure/areas.ts";
import { nominatimSource, overpassSource } from "./infrastructure/osm-places.ts";
import { osrmWalks, valhallaWalks } from "./infrastructure/walks.ts";

export interface NearbyFeatureDeps {
  fetch: typeof fetch;
  now: () => Date;
  warn: (message: string, fields: Record<string, unknown>) => void;
}

export function createNearbyFeature({ fetch: doFetch, now, warn }: NearbyFeatureDeps): Nearby {
  return new Nearby({
    places: [overpassSource(doFetch, "overpass-api.de"), overpassSource(doFetch, "overpass.private.coffee"), nominatimSource(doFetch)],
    addresses: [photonAddress(doFetch)],
    walks: [osrmWalks(doFetch), valhallaWalks(doFetch)],
    areas: [photonArea(doFetch), nominatimArea(doFetch)],
    reverses: [nominatimReverse(doFetch), photonStreet(doFetch)],
    now,
    warn,
  });
}

export type { Nearby } from "./application/nearby.ts";
export { registerNearbyRoutes } from "./presentation/nearby.routes.ts";
