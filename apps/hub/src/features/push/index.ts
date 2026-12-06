/** EPIC-P106 T106.10: die öffentliche Fläche — eine Fabrik, ein Pflicht-Parameter (D4); verdrahtet wird in `composition/push.ts`. */
import type { PushApi, PushClock, PushDb, PushSender, PushSettings, PushVapid, ServerMessages } from "./application/ports.ts";
import { PushService } from "./infrastructure/push-service.ts";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface PushDeps {
  db: PushDb;
  settings: PushSettings;
  sender: PushSender;
  vapid: PushVapid;
  render: ServerMessages;
  clock: PushClock;
  hosts: readonly string[];
  subject: string;
  hostId: string;
  retryDelaysMs: readonly number[];
}

export function createPushFeature(deps: PushDeps): PushApi {
  return new PushService(deps.db, deps.settings, {
    sender: deps.sender,
    vapid: deps.vapid,
    render: deps.render,
    now: deps.clock,
    hosts: deps.hosts,
    subject: deps.subject,
    hostId: deps.hostId,
    retryDelaysMs: deps.retryDelaysMs,
  });
}

export type { PushApi } from "./application/ports.ts";
