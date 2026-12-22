/**
 * EPIC-P106 T106.76 — Composition-Bindung für `reviews`: der Liegeplatz des
 * Journals kommt aus der Hub-Konfiguration, das Feature kennt nur den Pfad.
 * EPIC-P112 T112.30: I/O hinter ReviewsIo. T112.136: Session-Diff und Uhr bindet die Composition.
 */
import { createReviewsFeature, defaultReviewsIo, type ReviewsIo } from "../features/reviews/index.ts";
import { gitSessionDiff } from "../features/sessions/infrastructure/session-diff.ts";
import { systemClock } from "../features/sessions/application/system-clock.ts";

export interface WireReviewsInput {
  /** Absoluter Pfad des Review-Journals (`<dataDir>/reviews`). */
  dataDir: string;
  /** Tests können den Port überschreiben; Production: defaultReviewsIo(). */
  io?: ReviewsIo;
}

export function wireReviews(input: WireReviewsInput) {
  return createReviewsFeature({ dataDir: input.dataDir, io: input.io ?? defaultReviewsIo(), sessionDiff: gitSessionDiff, clock: systemClock });
}
