/**
 * EPIC-P106 T106.76: öffentliche Tür des reviews-Features — nur für Hub-Komposition und Routen.
 * EPIC-P112 T112.30: ReviewsIo-Defaults (node:* hinter Ports).
 */
import { setReviewsIoDefaults } from "./application/io-defaults.ts";
import type { ReviewsIo } from "./application/ports.ts";
import { ReviewStore } from "./application/review-store.ts";
import { createNodeReviewsIo } from "./infrastructure/node-io.ts";

/** Feature-Tür bindet node:*-Defaults, bevor Module ohne explizite Ports laufen. */
export function defaultReviewsIo(): ReviewsIo {
  return createNodeReviewsIo();
}

setReviewsIoDefaults(defaultReviewsIo());

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface ReviewsPorts {
  /** Journal+Snapshot-Liegeplatz (K7): `<dataDir>/reviews`. */
  dataDir: string;
  /** Datei-/Crypto-/Git-I/O — infrastructure liefert `createNodeReviewsIo()`. */
  io: ReviewsIo;
}

export function createReviewsFeature(ports: ReviewsPorts): ReviewStore {
  setReviewsIoDefaults(ports.io);
  return new ReviewStore(ports.dataDir, ports.io);
}

export type { ReviewsIo } from "./application/ports.ts";
