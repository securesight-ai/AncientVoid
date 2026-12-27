import { t } from "../../../shared/i18n/index.ts";
import { ChipStatic } from "../../../shared/ui/Chip.tsx";
import { tSwarm } from "../i18n.ts";

/**
 * Nutzerauftrag 23.12.2026: Unfertige Funktionen tragen ein sichtbares Beta-Schild, damit niemand mit
 * gesichertem Ergebnis rechnet. Das Schild steht neben Knopf oder Überschrift und im erklärenden Satz, nie im
 * beschrifteten Element: Specs und Screenreader suchen die Knöpfe mit exaktem Namen (ADR-0155 §7, EPIC-P117).
 */
export function SwarmBetaLabel() {
  return (
    <ChipStatic tone="warn" class="beta-chip" title={tSwarm("swarm.beta_hint")} data-testid="beta-label">
      {t("common.beta")}
    </ChipStatic>
  );
}

/** Der Grund in einem Satz, unter dem Kopf einer Fläche, die ein Schild trägt. */
export function SwarmBetaHint() {
  return (
    <p class="beta-hint dim">
      <SwarmBetaLabel /> {tSwarm("swarm.beta_hint")}
    </p>
  );
}
