/**
 * EPIC-P106 T106.10: der einzige direkte Pfad des Features nach core — der
 * Meldungskatalog von notifications, solange der dort wohnt. Die Composition
 * bindet denselben Port regulär; dieser Default dient nur der direkten
 * Konstruktion (eingefrorene Tests). Mit T106.56 (Umzug von notifications)
 * folgt dieser Pfad dem Ziel oder verschwindet.
 */
import { renderServerMessage } from "../../../../../../packages/core/src/modules/notifications/index.ts";
import type { ServerMessages } from "../application/ports.ts";

export const coreServerMessages: ServerMessages = {
  render: (key, locale, params) => renderServerMessage(key, locale, params),
};
