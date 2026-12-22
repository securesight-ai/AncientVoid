/**
 * EPIC-P106 T106.20 — Feature `commands` (ADR-0146): Befehle in Pläne.
 *
 * Früher lag das in `packages/core/src/modules/commands`; die Exporte dort sind weg. Nach außen
 * geht nur die Fabrik: sie nimmt den Port des Features (Modell-Tor = inference) und gibt die API.
 * Die Typen dafür liegen in `application/api.ts`, weil Verbraucher wie `route-context.ts` die
 * Feature-Oberfläche nach D2 nicht importieren dürfen.
 */
import type { CommandsApi } from "./application/api.ts";
import { planCommand as planCommandMitTor } from "./application/plan.ts";
import { transformText as transformTextMitTor } from "./application/model.ts";
import type { ModellTor } from "./application/ports.ts";
import { newPlanId } from "./infrastructure/ids.ts";

export type { CommandsApi } from "./application/api.ts";

/** Was `commands` von außen braucht — im Moment nur das Modell-Tor (inference). */
export interface CommandsPorts {
  tor: ModellTor;
}

/** Feature-Fabrik: API mit eingespieltem Port — eine Fabrik, ein Parameter (D4). */
export function createCommandsFeature(ports: CommandsPorts): CommandsApi {
  return {
    planCommand: (text, context, data, opts = {}) => planCommandMitTor(text, context, data, { ...opts, tor: ports.tor }),
    transformText: (model, transform, text) => transformTextMitTor(model, transform, text, ports.tor),
    newPlanId,
  };
}
