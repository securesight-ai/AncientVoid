/**
 * EPIC-P106 T106.76: öffentliche Tür des reviews-Features — nur für Hub-Komposition und Routen.
 */
import type { ReviewsIo } from "./application/ports.ts";
import { ReviewStore } from "./application/review-store.ts";
import { createNodeReviewsIo } from "./infrastructure/node-io.ts";

export function defaultReviewsIo(): ReviewsIo {
  return createNodeReviewsIo();
}

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface ReviewsPorts {
  /** Journal+Snapshot-Liegeplatz (K7): `<dataDir>/reviews`. */
  dataDir: string;
  /** Datei-/Crypto-/Git-I/O — infrastructure liefert `createNodeReviewsIo()`. */
  io: ReviewsIo;
}

export function createReviewsFeature(ports: ReviewsPorts): ReviewStore {
  return new ReviewStore(ports.dataDir, ports.io);
}

export type { ReviewsIo } from "./application/ports.ts";
