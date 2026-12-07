/**
 * EPIC-P106 T106.73 — Composition-Bindung für `push` (Weg B1, ADR-0146): Datenbank und Einstellungen
 * gehören der Composition, der Meldungstext kommt aus `notifications` (als Funktion, nicht als
 * Feature-Import — D1), der Versand aus der Infrastructure-Näht des Features.
 */
import { wireNotifications } from "./notifications.ts";
import { createPushFeature } from "../features/push/index.ts";
import { webPushSender } from "../features/push/infrastructure/web-push.sender.ts";
import type { PushFacade, PushOptions } from "../features/push/application/api.ts";
import type { PushDb, SettingsStore } from "../features/push/application/ports.ts";

export interface PushWiring {
  db: PushDb;
  settings: SettingsStore;
  options: PushOptions;
}

export function wirePush(wiring: PushWiring): PushFacade {
  return createPushFeature({
    db: wiring.db,
    settings: wiring.settings,
    sender: webPushSender,
    renderMessage: (key, locale, params) => wireNotifications().renderServerMessage(key, locale, params),
    options: wiring.options,
  });
}
