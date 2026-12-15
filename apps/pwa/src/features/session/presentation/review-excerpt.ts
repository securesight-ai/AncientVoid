import { type SessionDiffResult } from "../domain/diff-dto.ts";
import { mapHunkLines } from "../domain/diff-lines.ts";
import type { ReviewHooks } from "./diff-review-types.ts";

/** Ausschnitt um den Anker aus dem aktuellen Diff — echte Seiten-Nummern,
 * derselben Logik folgend, die der Hub beim Wiedervorlagen prüft. */
export function pickedExcerpt(diff: SessionDiffResult, picked: NonNullable<ReviewHooks["picked"]>): string | null {
  const files = picked.commit ? (diff.commits.find((c) => c.sha === picked.commit)?.files ?? []) : diff.files;
  const file = files.find((f) => f.path === picked.path);
  if (!file) return null;
  const texts: string[] = [];
  for (const hunk of file.hunks) {
    for (const line of mapHunkLines(hunk)) {
      const n = picked.side === "old" ? line.oldLine : line.newLine;
      if (n !== null && n >= picked.start && n <= picked.end) texts.push(line.text);
    }
  }
  return texts.length > 0 ? texts.join("\n") : null;
}
