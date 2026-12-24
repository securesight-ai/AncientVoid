/**
 * P112 T112.87 — Glocken-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createNotificationsFeature } from "../features/notifications/index.ts";
import { createNotificationsHttpClient } from "../features/notifications/infrastructure/api.ts";
import { createReadMarks } from "../features/notifications/infrastructure/read-marks.ts";
import type { NotificationSoundPort } from "../features/notifications/application/ports.ts";
import type { SoundPort } from "../features/settings/application/ports.ts";
import { sessionHash } from "./route.ts";
import { appHttp } from "../shared/session/http.ts";
import { getHubStatus, subscribeHubStatus } from "./shell/hub-status.ts";

const http = createNotificationsHttpClient(appHttp);
const marks = createReadMarks();

/** Einmal aus wirePwaFrame. */
export function wireNotificationsFeature(opts: {
  sound: SoundPort & { playCategory: NotificationSoundPort["playCategory"] };
  registerShortcut: (id: string, handler: (e: KeyboardEvent) => void) => () => void;
}): ReturnType<typeof createNotificationsFeature> {
  const { playCategory, loadSoundSettings, saveSoundSettings } = opts.sound;
  return createNotificationsFeature({
    api: http,
    hub: {
      connection: () => getHubStatus().connection,
      reachablePeers: () => getHubStatus().hosts.filter((h) => !h.self && h.state === "reachable").map((h) => h.hostId),
      pendingSessions: () => getHubStatus().approvals.map((a) => a.sessionId),
      subscribe: subscribeHubStatus,
    },
    marks,
    sound: {
      playCategory,
      isMuted: () => !loadSoundSettings().master,
      setMuted: (muted) => saveSoundSettings({ ...loadSoundSettings(), master: !muted }),
    },
    shell: { sessionHash, registerShortcut: opts.registerShortcut },
  });
}
