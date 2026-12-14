import { t } from "../../../shared/i18n/index.ts";
import type { NyxSummary } from "../domain/nyx-state.ts";

/** Nyx' Satz: eine feste Vorlage je Zustand, nie Agenten-Text (PRD §8.5). */
export function nyxSentence({ state, count }: NyxSummary): string {
  switch (state) {
    case "offline":
      return t("nyx.offline");
    case "approval":
      return count === 1 ? t("nyx.approval.one") : t("nyx.approval.other", { count });
    case "question":
      return count === 1 ? t("nyx.question.one") : t("nyx.question.other", { count });
    case "error":
      return count === 1 ? t("nyx.help.one") : t("nyx.help.other", { count });
    case "working":
      return count === 1 ? t("nyx.working.one") : t("nyx.working.other", { count });
    default:
      return t("nyx.quiet");
  }
}
