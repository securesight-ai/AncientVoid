/**
 * EPIC-P106 T106.76: öffentliche Tür des reviews-Features — nur für Hub-Komposition und Routen.
 */
import type { ReviewNote, ReviewNoteView } from "@ancientvoid/contracts";
import { ReviewStore } from "./application/review-store.ts";
import { createReviewViews, type DiffContext, type ReviewViews } from "./application/review-views.ts";
import type { Clock } from "./domain/clock.ts";
import type { ReviewsIo, SessionDiff } from "./application/ports.ts";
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
  /** Port: composition bindet `gitSessionDiff` aus sessions. */
  sessionDiff: SessionDiff;
  clock: Clock;
}

export interface ReviewsFeature {
  /** Kanonischer Zustand (Journal + Snapshot, K7). */
  store: ReviewStore;
  /** Diff-/HEAD-Kontext je Session (5 s gecacht). */
  diffContext(sessionId: string, workdir: string, baseSha: string | null | undefined): Promise<DiffContext>;
  /** Notizen mit Anker-Urteil (ADR-0055 §2). */
  anchorViews(sessionId: string, workdir: string, baseSha: string | null | undefined, notes: readonly ReviewNote[]): Promise<ReviewNoteView[]>;
  resetDiffCacheForTests(): void;
}

export function createReviewsFeature(ports: ReviewsPorts): ReviewsFeature {
  const store = new ReviewStore(ports.dataDir, ports.io);
  const views: ReviewViews = createReviewViews({
    sessionDiff: ports.sessionDiff,
    headSha: (workdir) => ports.io.gitHeadSha(workdir),
    clock: ports.clock,
  });
  return { store, diffContext: views.diffContextFor, anchorViews: views.anchorViews, resetDiffCacheForTests: views.resetDiffCacheForTests };
}

export type { ReviewsIo, SessionDiff } from "./application/ports.ts";
