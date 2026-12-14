import { t } from "../../../shared/i18n/index.ts";
import { Card } from "../../../shared/ui/index.ts";

/**
 * EPIC-P104 (ADR-0147): Games-Anmeldepunkt — nur Registry + Platzhalterkarte.
 * Spiele selbst und Team-Bedienung folgen in nachfolgenden Epics.
 */
export function GamesTab() {
  return (
    <Card>
      <p class="dim">{t("media.games_placeholder")}</p>
    </Card>
  );
}
