/** i18n-Helfer bleibt außerhalb der Domäne; reine Diff-Logik in `domain/diff-lines.ts`. */
export {
  diffLineClass,
  isOneSided,
  mapHunkLines,
  pairHunkLines,
  type MappedDiffLine,
  type SplitRow,
} from "./domain/diff-lines.ts";
import { fmtNumber } from "../../shared/i18n/format.ts";
import { t } from "../../shared/i18n/index.ts";

/** Text für einen Commit über der Größenkante (BUG-0204): Zahl und Befund statt Ballast —
 * und nie so formuliert, als wäre die Session schuld. */
export function oversizeNote(oversize: { files: number | null; changedLines: number | null } | undefined): string {
  if (!oversize) return "";
  if (oversize.files === null || oversize.changedLines === null) {
    return "Diff zu groß zum Aufzählen — im Terminal ansehen: git show <sha>";
  }
  const dateien = oversize.files === 1 ? t("diff.file_one") : t("diff.files_n", { n: fmtNumber(oversize.files) });
  return t("diff.oversize_note", { dateien, lines: fmtNumber(oversize.changedLines) });
}
