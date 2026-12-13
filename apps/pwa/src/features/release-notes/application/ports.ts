import type { ReleaseNotesDetail, ReleaseNotesListReport } from "@ancientvoid/contracts";

/** Port: Release-Notes-HTTP ohne shared/api. */
export interface ReleaseNotesClient {
  projects: () => Promise<{ projects: { name: string; path: string }[] }>;
  releaseNotes: (target: string) => Promise<ReleaseNotesListReport>;
  releaseNotesDetail: (target: string, mergeSha: string) => Promise<ReleaseNotesDetail>;
}
