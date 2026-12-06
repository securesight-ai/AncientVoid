/**
 * EPIC-P106 T106.10: Verdrahtung für push (ADR-0146). Der Meldungsport zeigt auf
 * `notifications`, solange das noch in core wohnt — nur hier, nicht im Feature.
 */
import { renderServerMessage, type HubDatabase, type SettingsStore } from "@ancientvoid/core";
import { DEFAULT_PUSH_HOSTS } from "@ancientvoid/contracts";
import { createPushFeature } from "../features/push/index.ts";
import type { PushApi, PushOptions } from "../features/push/application/ports.ts";
import { webPushSender, webPushVapid } from "../features/push/infrastructure/web-push.ts";

export type { PushApi } from "../features/push/application/ports.ts";

export function wirePush(db: HubDatabase, settings: SettingsStore, opts: PushOptions = {}): PushApi {
  return createPushFeature({
    db,
    settings,
    sender: opts.sender ?? webPushSender,
    vapid: opts.vapid ?? webPushVapid,
    render: { render: renderServerMessage },
    clock: opts.now ?? (() => new Date()),
    hosts: opts.hosts ?? DEFAULT_PUSH_HOSTS,
    subject: opts.subject ?? "mailto:ancientvoid@localhost",
    hostId: opts.hostId ?? "local",
    retryDelaysMs: opts.retryDelaysMs ?? [2_000, 10_000, 30_000],
  });
}
