import type { ReleaseNotesDetail, ReleaseNotesListReport } from "@ancientvoid/contracts";

/** ADR-0093: Release-Notes eines Git-Verlaufs — Liste klein, Detail je Merge-SHA. */
export interface ReleaseNotesApi {
  list(root: string, maxEntries?: number): Promise<ReleaseNotesListReport>;
  detail(root: string, mergeSha: string): Promise<ReleaseNotesDetail>;
}
