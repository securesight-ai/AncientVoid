import type { ReleaseNotesDetail, ReleaseNotesListReport } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { ReleaseNotesClient } from "../application/ports.ts";

/** Feature-eigene Release-Notes-HTTP-Methoden (T112.71). */
export function createReleaseNotesHttpClient({ api }: Http): ReleaseNotesClient {
  return {
    projects: () => api<{ projects: { name: string; path: string }[] }>("/api/projects"),
    releaseNotes: (target) => api<ReleaseNotesListReport>(`/api/release-notes?${target}`),
    releaseNotesDetail: (target, mergeSha) =>
      api<ReleaseNotesDetail>(
        `/api/release-notes/detail?${target}&merge=${encodeURIComponent(mergeSha)}`,
      ),
  };
}
