import {
  FABRIC_SCHEMA_VERSION,
  MergeQueueEntry,
  type MergeQueueEntry as MergeQueueEntryT,
} from "@ancientvoid/contracts";

/**
 * EPIC-P96 T96.8: serialisierte Merge-Queue mit CAS gegen den Zielbranch-Tip.
 * Doppel-Enqueue über idempotencyKey ist no-op (AC-P96-7 / Q16).
 */

export type MergeEnqueueResult =
  | { ok: true; entry: MergeQueueEntryT; created: boolean }
  | { ok: false; reason: string };

export type CasPromoteResult =
  | { ok: true; entry: MergeQueueEntryT }
  | {
      ok: false;
      reason: "not_found" | "cas_mismatch" | "already_merged" | "not_queued" | "cancelled";
      detail: string;
      entry?: MergeQueueEntryT;
    };

function slugId(prefix: string, raw: string): string {
  const body = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const core = /^[a-z]/.test(body) ? body : `x${body ? `-${body}` : ""}`;
  return `${prefix}-${core}`.slice(0, 64).replace(/-+$/g, "") || `${prefix}-x`;
}

export class FabricMergeQueue {
  private entries: MergeQueueEntryT[] = [];
  private persist: ((entries: MergeQueueEntryT[]) => void) | null = null;

  /** K7 (T96.16): läuft nach jeder Änderung, bevor der Aufrufer handelt; ein Wurf macht die Änderung nicht rückgängig. */
  setPersist(persist: ((entries: MergeQueueEntryT[]) => void) | null): void {
    this.persist = persist;
  }

  private save(): void {
    this.persist?.(this.snapshot());
  }

  snapshot(): MergeQueueEntryT[] {
    return structuredClone(this.entries);
  }

  replace(entries: readonly MergeQueueEntryT[]): void {
    this.entries = structuredClone([...entries]);
  }

  get(id: string): MergeQueueEntryT | undefined {
    return this.entries.find((e) => e.id === id);
  }

  byIdempotency(key: string): MergeQueueEntryT | undefined {
    return this.entries.find((e) => e.idempotencyKey === key);
  }

  /** Nächster queued-Eintrag in FIFO-Reihenfolge. */
  nextQueued(): MergeQueueEntryT | undefined {
    return this.entries.find((e) => e.status === "queued");
  }

  enqueue(input: {
    projectId: string;
    candidateId: string;
    expectedBaseSha: string;
    candidateSha: string;
    idempotencyKey: string;
    at: string;
    id?: string;
  }): MergeEnqueueResult {
    const existing = this.byIdempotency(input.idempotencyKey);
    if (existing) return { ok: true, entry: existing, created: false };

    const entry = MergeQueueEntry.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: input.id ?? slugId("merge", input.idempotencyKey),
      projectId: input.projectId,
      candidateId: input.candidateId,
      expectedBaseSha: input.expectedBaseSha,
      candidateSha: input.candidateSha,
      idempotencyKey: input.idempotencyKey,
      status: "queued",
      mergedAt: null,
      finalSha: null,
      createdAt: input.at,
    });
    this.entries.push(entry);
    try {
      this.save();
    } catch (error) {
      this.entries.pop();
      throw error;
    }
    return { ok: true, entry, created: true };
  }

  /**
   * CAS-Promotion: Tip muss `expectedBaseSha` sein; sonst cas_failed (kein Merge).
   * Bereits gemergter Eintrag mit gleichem Key liefert already_merged ohne Doppelwirkung.
   */
  attemptCas(input: {
    entryId: string;
    observedTipSha: string;
    finalSha: string;
    at: string;
  }): CasPromoteResult {
    const entry = this.entries.find((e) => e.id === input.entryId);
    if (!entry) return { ok: false, reason: "not_found", detail: `Unbekannter Queue-Eintrag ${input.entryId}` };

    if (entry.status === "merged") {
      return { ok: false, reason: "already_merged", detail: `Bereits gemergt als ${entry.finalSha}`, entry };
    }
    if (entry.status === "cancelled") {
      return { ok: false, reason: "cancelled", detail: "Queue-Eintrag cancelled", entry };
    }
    if (entry.status !== "queued" && entry.status !== "promoting") {
      return {
        ok: false,
        reason: "not_queued",
        detail: `Status ${entry.status} ist nicht promote-fähig`,
        entry,
      };
    }

    entry.status = "promoting";

    if (input.observedTipSha !== entry.expectedBaseSha) {
      entry.status = "cas_failed";
      this.save();
      return {
        ok: false,
        reason: "cas_mismatch",
        detail: `CAS: Tip ${input.observedTipSha} ≠ erwartet ${entry.expectedBaseSha}`,
        entry,
      };
    }

    entry.status = "merged";
    entry.mergedAt = input.at;
    entry.finalSha = input.finalSha;
    this.save();
    return { ok: true, entry };
  }

  cancel(entryId: string): boolean {
    const entry = this.entries.find((e) => e.id === entryId);
    if (!entry) return false;
    if (entry.status === "merged") return false;
    entry.status = "cancelled";
    this.save();
    return true;
  }

  reject(entryId: string): boolean {
    const entry = this.entries.find((e) => e.id === entryId);
    if (!entry) return false;
    if (entry.status === "merged") return false;
    entry.status = "rejected";
    this.save();
    return true;
  }
}
