/** EPIC-P106 T106.73: öffentliche Tür des Push-Features — nur für Hub-Komposition und Routen. */
import { PushService } from "./application/push.service.ts";
import type { PushFacade } from "./application/api.ts";
import type { PushOptions } from "./application/api.ts";
import { createSqlitePushSubscriptions } from "./infrastructure/sqlite-subscription-repository.ts";
import type { PushDb, PushSender, ServerMessageRenderer, SettingsStore } from "./application/ports.ts";

export type { PushFacade } from "./application/api.ts";
export type { PushSender } from "./application/ports.ts";

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface PushPorts {
  db: PushDb;
  settings: SettingsStore;
  sender: PushSender;
  renderMessage: ServerMessageRenderer;
  options: PushOptions;
}

export function createPushFeature(ports: PushPorts): PushFacade {
  const subscriptions = createSqlitePushSubscriptions(ports.db);
  const settings = ports.settings;
  const sender = ports.sender;
  const renderMessage = ports.renderMessage;
  const options = ports.options;
  return new PushService({ subscriptions, settings, sender, renderMessage, options });
}
