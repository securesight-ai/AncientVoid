import type { ReviewNote, ReviewNoteView } from "@ancientvoid/contracts";
import { validateNote } from "../domain/anchor-validation.ts";
import type { Clock } from "../domain/clock.ts";
import type { SessionDiffResult } from "../domain/session-diff.ts";
import type { SessionDiff } from "./ports.ts";

/** Diff + HEAD kurz cachen — Notizliste validiert sonst bei jedem Poll doppelt gegen git. */
const DIFF_CACHE_TTL_MS = 5_000;

export interface DiffContext {
  diff: SessionDiffResult;
  head: string | null;
}

export interface ReviewViewsDeps {
  sessionDiff: SessionDiff;
  /** Aktueller HEAD eines Workdir (null: kein Repo/kein Commit). */
  headSha(workdir: string): Promise<string | null>;
  clock: Clock;
}

interface CacheEntry extends DiffContext {
  at: number;
}

/**
 * Diff-/HEAD-Kontext je Session (5 s TTL, höchstens ~100 Einträge) und daraus
 * die Anker-Urteile. Zustand gehört zur Instanz, nicht zum Modul.
 */
export function createReviewViews(deps: ReviewViewsDeps) {
  const { sessionDiff, headSha, clock } = deps;
  const diffCache = new Map<string, CacheEntry>();

  async function diffContextFor(sessionId: string, workdir: string, baseSha: string | null | undefined): Promise<DiffContext> {
    const cached = diffCache.get(sessionId);
    if (cached && clock.nowMs() - cached.at < DIFF_CACHE_TTL_MS) return cached;
    const [diff, head] = await Promise.all([sessionDiff.diff(workdir, baseSha), headSha(workdir)]);
    const entry: CacheEntry = { at: clock.nowMs(), diff, head };
    if (diffCache.size > 100) diffCache.clear();
    diffCache.set(sessionId, entry);
    return entry;
  }

  /** Anker-Urteile für die Notizen einer Session; ist der Diff nicht bestimmbar, bleibt alles `unclear`. */
  async function anchorViews(
    sessionId: string,
    workdir: string,
    baseSha: string | null | undefined,
    notes: readonly ReviewNote[],
  ): Promise<ReviewNoteView[]> {
    const context = await diffContextFor(sessionId, workdir, baseSha);
    return notes.map((note) => {
      if (context.diff.error) {
        return { ...note, anchorState: "unclear", staleReason: `Diff nicht bestimmbar: ${context.diff.error}` };
      }
      return { ...note, ...validateNote(note, context.diff, context.head) };
    });
  }

  return {
    diffContextFor,
    anchorViews,
    /** Nur für Tests: Cache verwerfen, wenn das Repo unter dem Hub weg geändert wurde (Produktion toleriert 5 s, Tests nicht). */
    resetDiffCacheForTests(): void {
      diffCache.clear();
    },
  };
}

export type ReviewViews = ReturnType<typeof createReviewViews>;
