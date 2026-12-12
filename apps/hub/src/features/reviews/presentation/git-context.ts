import { reviewsIo } from "../application/io-defaults.ts";

/** EPIC-P36: aktueller HEAD des Session-Workdir — Identitätsbestandteil des
 * uncommitteten Rests. Kein Repo/kein Commit → null (ehrlich, nicht geraten).
 * EPIC-P112 T112.30: git hinter ReviewsIo (kein node:child_process in presentation). */
export async function currentHeadSha(workdir: string): Promise<string | null> {
  return reviewsIo().gitHeadSha(workdir);
}
