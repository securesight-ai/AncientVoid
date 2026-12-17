import type { SecondOpinionDiffPort } from "../application/second-opinion-ports.ts";
import { getSessionDiff } from "./session-diff.ts";
import { gitHeadSha } from "./git-diff.ts";

/** Die Meldung eines gescheiterten git-Aufrufs — stderr vor der Node-Hülle, gekürzt. */
function gitMeldung(err: unknown): string {
  const stderr = (err as { stderr?: unknown }).stderr;
  const text = typeof stderr === "string" && stderr.trim() !== "" ? stderr.trim() : err instanceof Error ? err.message : String(err);
  return text.slice(0, 200);
}

/**
 * EPIC-P117 T117.9 — der Diff-Stand einer Quelle für die Zweitmeinung: derselbe Diff wie
 * `GET /api/sessions/:id/diff` (Sitzungsdiff gegen ihre Basis), dazu die HEAD, die der
 * Bezug der Freigabe nennt (ADR-0155 §1). Ohne Commit, außerhalb eines Repos oder ohne
 * Änderungen gibt es einen benannten Fehler — nie einen leeren Diff, der wie einer aussieht.
 */
export const gitSecondOpinionDiff: SecondOpinionDiffPort = async (input) => {
  try {
    const [head, diff] = await Promise.all([gitHeadSha(input.workdir), getSessionDiff(input.workdir, input.base)]);
    if (diff.error) return { error: diff.error };
    return { baseRef: diff.baseRef, headSha: head, patch: diff.patch, truncated: diff.truncated };
  } catch (err) {
    return { error: `Diff-Stand nicht lesbar: ${gitMeldung(err)}` };
  }
};
