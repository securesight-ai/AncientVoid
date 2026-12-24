import { t } from "../../../shared/i18n/index.ts";
import { ChipStatic } from "../../../shared/ui/Chip.tsx";
import { tSession } from "../i18n.ts";

/**
 * Nutzerauftrag 23.12.2026: Unfertige Funktionen tragen ein sichtbares Beta-Schild, damit niemand mit
 * gesichertem Ergebnis rechnet. Das Schild steht neben Knopf oder Überschrift, nie im beschrifteten
 * Element: Specs und Screenreader suchen die Knöpfe mit exaktem Namen (ADR-0155 §7–§5, EPIC-P117).
 */
export function BetaLabel() {
  return (
    <ChipStatic tone="warn" class="beta-chip" title={tSession("session.beta_hint")} data-testid="beta-label">
      {t("common.beta")}
    </ChipStatic>
  );
}

/** Der Grund in einem Satz, unter dem Kopf einer Fläche, die ein Schild trägt. */
export function BetaHint() {
  return <p class="beta-hint dim">{tSession("session.beta_hint")}</p>;
}
