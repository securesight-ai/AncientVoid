import type { NyxSummary } from "../domain/nyx-state.ts";
import { tNyx } from "../i18n.ts";

/** Nyx' Satz: eine feste Vorlage je Zustand, nie Agenten-Text (PRD §8.5). */
export function nyxSentence({ state, count }: NyxSummary): string {
  switch (state) {
    case "offline":
      return tNyx("nyx.offline");
    case "approval":
      return count === 1 ? tNyx("nyx.approval.one") : tNyx("nyx.approval.other", { count });
    case "question":
      return count === 1 ? tNyx("nyx.question.one") : tNyx("nyx.question.other", { count });
    case "error":
      return count === 1 ? tNyx("nyx.help.one") : tNyx("nyx.help.other", { count });
    case "working":
      return count === 1 ? tNyx("nyx.working.one") : tNyx("nyx.working.other", { count });
    default:
      return tNyx("nyx.quiet");
  }
}
