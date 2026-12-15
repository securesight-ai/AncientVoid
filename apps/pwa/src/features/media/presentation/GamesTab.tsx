import { Card } from "../../../shared/ui/index.ts";
import { tMedia } from "../i18n.ts";

/**
 * EPIC-P104 (ADR-0147): Games-Anmeldepunkt — nur Registry + Platzhalterkarte.
 * Spiele selbst und Team-Bedienung folgen in nachfolgenden Epics.
 */
export function GamesTab() {
  return (
    <Card>
      <p class="dim">{tMedia("media.games_placeholder")}</p>
    </Card>
  );
}
