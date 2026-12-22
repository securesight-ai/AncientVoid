import { fmtNumber } from "../../../shared/i18n/format.ts";
import { t } from "../../../shared/i18n/index.ts";
import { useCounted } from "./use-counted.ts";
import { ContextBar } from "./ContextBar.tsx";
import type { QuotaSummary } from "./run-progress-text.ts";
import { type SessionTokenTotals } from "../domain/session-dto.ts";
import { contextLevel } from "../domain/run-stats.ts";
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

/**
 * EPIC-P43 T43.4: die Statuszeile ersetzt das Metrikband — nur Gemessenes (Kleinkram-Regel 1:
 * Unbekanntes schweigt hier und steht im Bericht). Tokens zählen auf ihren neuen Wert zu; der
 * Kontext steht als Balken mit den Schwellen 50/70 %, sobald Füllung und Fenster gemeldet sind
 * (EPIC-P20 T20.5). Am Handy blendet die zusammengeklappte Leiste (30.11.2026) nur die Texte
 * dieser Zeile aus — der Balken bleibt als dünne Linie stehen.
 *
 * BUG-0184 / ADR-0084: die zwei Token-Zahlen stehen beschriftet nebeneinander — „erzeugt“, was
 * das Modell geschrieben hat, und „verarbeitet“, was seine Aufrufe bekommen haben. Ein nacktes
 * „Σ Tokens“ war die Quadratur des Kontexts und ist verboten.
 */
export function StatusLine(input: StatusLineInput) {
  const { fill, windowTokens, quota } = input;
  const base = statusLineParts(input);
  const shown = base.shown;
  // Gezaehlt animiert nur die aussagekraeftigste vorhandene Zahl: erst „erzeugt“,
  // sonst „verarbeitet“. Die andere bleibt exakt (ADR-0084: zwei Zahlen, keine Mixtur).
  const animateGenerated = shown.generated !== null;
  const counted = useCounted(animateGenerated ? (shown.generated ?? 0) : (shown.processed ?? 0));
  const tokenTexts =
    shown.generated === null && shown.processed === null
      ? []
      : tokenParts({
          generated: shown.generated === null ? null : animateGenerated ? Math.round(counted) : shown.generated,
          processed: shown.processed === null ? null : animateGenerated ? shown.processed : Math.round(counted),
          estimated: shown.estimated,
        });
  if (base.empty) return null;
  const text = [...tokenTexts, ...base.contextTexts].join(" · ");
  return (
    <div class="run-meta status-line num">
      {text !== "" && (
        <span class={`run-tokens ${contextLevel(fill, windowTokens) ?? ""}`} title={text}>
          {text}
        </span>
      )}
      {base.windowKnown && <ContextBar fill={fill} windowTokens={windowTokens} />}
      {base.outputLimit !== null && <span>{base.outputLimit}</span>}
      {base.quotaKnown && <span class={`run-quota ${quota.level}`} title={quota.hint}>{quota.text}</span>}
    </div>
  );
}
