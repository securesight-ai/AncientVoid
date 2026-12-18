import type { SaveDraftInput, SessionDraft } from "@ancientvoid/contracts";
import type { DraftRepository } from "./ports.ts";

export type SaveDraftResult = { ok: true; draft: SessionDraft } | { ok: false; conflict: SessionDraft };

/**
 * T8.4 / ADR-0025: drafts with optimistic concurrency. Saving from an old
 * revision is a conflict and returns what is stored — the device decides,
 * nothing is overwritten silently. An empty save deletes the draft.
 */
export class DraftStore {
  private readonly repo: DraftRepository;

  constructor(repo: DraftRepository) {
    this.repo = repo;
  }

  get(sessionId: string): SessionDraft {
    const row = this.repo.find(sessionId);
    if (!row) return { sessionId, text: "", attachmentIds: [], revision: 0, updatedAt: null, device: null };
    return { sessionId, text: row.text, attachmentIds: JSON.parse(row.attachmentIds) as string[], revision: row.revision, updatedAt: row.updatedAt, device: row.device };
  }

  save(sessionId: string, input: SaveDraftInput, device: string | null): SaveDraftResult {
    const current = this.get(sessionId);
    if (input.baseRevision !== current.revision) {
      // Same content from two devices is no conflict.
      if (input.text === current.text && JSON.stringify(input.attachmentIds) === JSON.stringify(current.attachmentIds)) return { ok: true, draft: current };
      return { ok: false, conflict: current };
    }
    const revision = current.revision + 1;
    const now = new Date().toISOString();
    // Ein leerer Entwurf behält die Zeile, damit die Revision weiterzählt (ein altes Gerät kollidiert weiter).
    const empty = !input.text && input.attachmentIds.length === 0;
    this.repo.upsert(sessionId, { text: empty ? "" : input.text, attachmentIds: empty ? "[]" : JSON.stringify(input.attachmentIds), revision, updatedAt: now, device });
    return { ok: true, draft: this.get(sessionId) };
  }
}
