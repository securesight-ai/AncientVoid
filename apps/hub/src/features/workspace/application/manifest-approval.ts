import type { ManifestApprovalInput, ManifestApprovalRecord, ManifestApprovalRepository } from "./ports.ts";

/**
 * EPIC-P29 T29.2 / ADR-0051 §2: Menschengesteuerte Hash-Freigabe pro Projekt.
 * Schlüssel ist (project, manifestHash) — was ausgeführt wird, ist der
 * Manifest-Inhalt; derselbe Inhalt braucht keine zweite Zustimmung, jeder
 * geänderte Hash genau eine neue. Agentenausgaben können nichts registrieren:
 * `approve()` ist bewusst ein schlichter, von der Route/Policy (ADR-0021,
 * Mensch entscheidet) aufgerufener Baustein, kein Ereignis-Konsument.
 */
export type { ManifestApprovalInput, ManifestApprovalRecord };

export class ManifestApprovalStore {
  private readonly repo: ManifestApprovalRepository;

  constructor(repo: ManifestApprovalRepository) {
    this.repo = repo;
  }

  isApproved(project: string, manifestHash: string): boolean {
    return this.repo.isApproved(project, manifestHash);
  }

  approve(input: ManifestApprovalInput): ManifestApprovalRecord {
    const record: ManifestApprovalRecord = { ...input, approvedAt: new Date().toISOString() };
    this.repo.upsert(record);
    return record;
  }

  list(project: string): ManifestApprovalRecord[] {
    return this.repo.list(project);
  }
}
