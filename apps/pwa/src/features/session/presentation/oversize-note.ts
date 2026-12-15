import { fmtNumber } from "../../../shared/i18n/format.ts";
import { tSession } from "../i18n.ts";

/** Text für einen Commit über der Größenkante (BUG-0204): Zahl und Befund statt Ballast —
 * und nie so formuliert, als wäre die Session schuld. */
export function oversizeNote(oversize: { files: number | null; changedLines: number | null } | undefined): string {
  if (!oversize) return "";
  if (oversize.files === null || oversize.changedLines === null) {
    return "Diff zu groß zum Aufzählen — im Terminal ansehen: git show <sha>";
  }
  const dateien = oversize.files === 1 ? tSession("session.file_one") : tSession("session.files_n", { n: fmtNumber(oversize.files) });
  return tSession("session.oversize_note", { dateien, lines: fmtNumber(oversize.changedLines) });
}
