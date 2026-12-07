/**
 * EPIC-P106 T106.76 — Composition-Bindung für `reviews`: der Liegeplatz des
 * Journals kommt aus der Hub-Konfiguration, das Feature kennt nur den Pfad.
 */
import { createReviewsFeature } from "../features/reviews/index.ts";
import type { ReviewStore } from "../features/reviews/application/api.ts";

export interface WireReviewsInput {
  /** Absoluter Pfad des Review-Journals (`<dataDir>/reviews`). */
  dataDir: string;
}

export function wireReviews(input: WireReviewsInput): ReviewStore {
  return createReviewsFeature({ dataDir: input.dataDir });
}
