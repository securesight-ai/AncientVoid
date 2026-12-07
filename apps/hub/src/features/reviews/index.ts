/** EPIC-P106 T106.76: öffentliche Tür des reviews-Features — nur für Hub-Komposition und Routen. */
import { ReviewStore } from "./application/review-store.ts";

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface ReviewsPorts {
  /** Journal+Snapshot-Liegeplatz (K7): `<dataDir>/reviews`. */
  dataDir: string;
}

export function createReviewsFeature(ports: ReviewsPorts): ReviewStore {
  return new ReviewStore(ports.dataDir);
}
