/**
 * EPIC-P112 T112.30: Defaults für ReviewsIo, gesetzt von der Feature-Tür (index.ts).
 * application/presentation importieren kein node:*; Tests laden die Tür.
 */
import type { ReviewsIo } from "./ports.ts";

let defaults: ReviewsIo | null = null;

export function setReviewsIoDefaults(next: ReviewsIo): void {
  defaults = next;
}

export function reviewsIo(): ReviewsIo {
  if (!defaults) {
    throw new Error("reviews io defaults unset — import features/reviews/index.ts first");
  }
  return defaults;
}
