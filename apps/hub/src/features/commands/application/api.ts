/**
 * EPIC-P106 T106.20 — die gebundene Oberfläche von `commands`.
 *
 * `commands` redet mit keinem anderen Feature direkt: es braucht eine Fähigkeit (Modell-Anfragen
 * durch die Pforte) und bekommt sie als Port. Diese Datei hält, was nach außen gebunden wird —
 * deshalb hier und nicht in `index.ts`: `index.ts` ist die Feature-Oberfläche, die nach D2 nur
 * `composition/` und `main.ts` importieren dürfen, Verbraucher wie `route-context.ts` brauchen
 * den Typ trotzdem.
 */
import type { CommandContext } from "@ancientvoid/contracts";
import type { Intent } from "../domain/parse.ts";
import type { PlannerModelConfig } from "./model.ts";
import type { ModellTor } from "./ports.ts";
import type { Planned } from "./plan.ts";
import type { ResolveData } from "./resolve.ts";

/** Die API des Planers mit eingespieltem Port (derselbe Aufruf wie bisher, nur ohne Tor-Parameter). */
export interface CommandsApi {
  planCommand(
    text: string,
    context: CommandContext,
    data: ResolveData,
    opts?: { model?: PlannerModelConfig | undefined; answers?: Record<string, string>; intent?: Intent },
  ): Promise<Planned>;
  /** Modell-Anfrage der Transform-Route — läuft über dieselbe Pforte wie der Planer. */
  hintergrundAnfrage: ModellTor["hintergrundAnfrage"];
  /** Frische Plan-Id (UUID) — Zufall bleibt außerhalb von `presentation/`. */
  newPlanId(): string;
}
