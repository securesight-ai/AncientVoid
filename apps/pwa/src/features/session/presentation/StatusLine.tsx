import { fmtNumber } from "../../../shared/i18n/format.ts";
import { t } from "../../../shared/i18n/index.ts";
import type { QuotaSummary } from "./run-progress-text.ts";
import { type SessionTokenTotals } from "../domain/session-dto.ts";
import { tokenParts } from "./run-stats-text.ts";
import { tSession } from "../i18n.ts";

const fmt = { format: (n: number) => fmtNumber(n) };

export interface StatusLineInput {
  /** Die Bilanz aus `GET /api/sessions/:id/tokens`, null solange sie lädt. */
  totals: SessionTokenTotals | null;
  /** `record.tokensEst` — damit „verarbeitet“ nicht fehlt, während die Bilanz lädt. */
  processedFallback: number | null;
  fill: number | null;
  windowTokens: number | null;
  maxOutputTokens: number | null;
  quota: QuotaSummary;
}

/**
 * Was die Zeile zeigt, als reine Funktion und ohne Zählanimation: SessionTail entscheidet
 * damit, ob die Leiste etwas zusammenzufassen hat (Nutzerwunsch 30.11.2026).
 */
export function statusLineParts(input: StatusLineInput) {
  const shown = input.totals ?? { generated: null, processed: input.processedFallback, estimated: false };
  const tokenTexts = tokenParts({ generated: shown.generated, processed: shown.processed, estimated: shown.estimated });
  const { fill, windowTokens } = input;
  const windowKnown = fill !== null && windowTokens !== null && windowTokens > 0;
  const contextTexts: string[] = [];
  if (windowKnown) {
    const pct = Math.round((fill / windowTokens) * 100);
    contextTexts.push(tSession("session.context_free", { "pct": pct, "free": fmt.format(Math.max(0, windowTokens - fill)), "window": fmt.format(windowTokens) }));
  } else if (fill !== null) contextTexts.push(tSession("session.context_tokens_dyn", { "n": fmt.format(fill) }));
  else if (windowTokens !== null) contextTexts.push(tSession("session.context_window_tokens", { "n": fmt.format(windowTokens) }));
  const outputLimit = input.maxOutputTokens !== null ? `${tSession("session.output_limit")} ${fmt.format(input.maxOutputTokens)} ${t("common.tokens")}` : null;
  const quotaKnown = input.quota.level !== "none";
  return {
    shown,
    tokenTexts,
    contextTexts,
    windowKnown,
    outputLimit,
    quotaKnown,
    empty: tokenTexts.length === 0 && contextTexts.length === 0 && outputLimit === null && !quotaKnown,
  };
}
