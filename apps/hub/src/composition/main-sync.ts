/**
 * Composition: laufende Main-Synchronisation (EPIC-P67 T67.5/T67.6, aus legacy.ts gelöst, EPIC-P106 T106.67).
 * Ein Fetch je Projekt je Takt (K8). Meldungen werden persistente Benachrichtigungen
 * (mit Aktionsknopf im ask-Modus) und gehen über die Sessions an Web-Push.
 */
import { sessionMainSyncPath, type HubLogger } from "@ancientvoid/contracts";
import type { SessionsService } from "../features/sessions/application/sessions-service.ts";
import { MainSyncScheduler, defaultWorkspaceIo, type MainSyncSettingsService } from "./workspace.ts";
import { wireNotifications } from "./notifications.ts";

type Notice = Parameters<ConstructorParameters<typeof MainSyncScheduler>[0]["notice"]>[0];

export interface MainSyncWiring {
  sessions: SessionsService;
  service: MainSyncSettingsService;
  logger: Pick<HubLogger, "warn">;
}

export function wireMainSyncScheduler({ sessions, service, logger }: MainSyncWiring): MainSyncScheduler {
  const projectName = (path: string) => wireNotifications().projectName(path);
  const notice = (n: Notice): void => {
    const where = `${projectName(n.projectPath)} ·`;
    if (n.kind === "behind") {
      void (
        sessions.pushNotification(
          n.sessionId,
          {
            level: "warning",
            title: `${where} ${n.behind} ${n.behind === 1 ? "Commit" : "Commits"} hinter main`,
            // BUG-0224: je Projekt und Stand eine Meldung — wie viele Sessions
            // hinterherlaufen, steht im Detail (vorher: eine Row je Session).
            detail:
              n.sessions > 1
                ? `origin/${n.branch} ist vorgerückt — ${n.sessions} Sessions laufen hinterher.`
                : `origin/${n.branch} ist vorgerückt — aktualisieren, wenn die Session wartet.`,
            // ask-Modus = Rückfrage: eigener Kind, damit Glow/Sound die Aktions-Taxonomie trifft (P64/P65)
            kind: n.mode === "ask" ? "mainsync.behind_ask" : "mainsync.behind",
          },
          n.mode === "ask" ? { label: "Jetzt aktualisieren", method: "POST", path: sessionMainSyncPath(n.sessionId) } : null,
        ) ?? Promise.resolve(null)
      );
      return;
    }
    if (n.kind === "conflict") {
      void sessions.pushNotification(n.sessionId, {
        level: "warning",
        title: `${where} Main-Sync-Konflikt`,
        detail: `Konflikt in ${n.files.join(", ") || "?"} — in der Session lösen, der Hub mischt nichts halb ein.`,
        kind: "mainsync.conflict",
      });
      return;
    }
    if (n.kind === "applied") {
      void sessions.pushNotification(n.sessionId, {
        level: "success",
        title: `${where} main eingemischt`,
        detail: `origin/main ist jetzt Teil der Session (${n.result.to}).`,
        kind: "mainsync.applied",
      });
      return;
    }
    void sessions.pushNotification(n.sessionId, {
      level: "error",
      title: `${where} Main-Sync gescheitert`,
      detail: n.detail ?? n.reason,
      kind: "mainsync.failed",
    });
  };
  return new MainSyncScheduler({
    io: defaultWorkspaceIo(),
    settingsFor: (projectPath) => service.effective(projectPath),
    candidates: () => sessions.mainSyncCandidates(),
    apply: (sessionId) => sessions.mainSyncApply(sessionId, { skipFetch: true }),
    notice,
    warn: (message, fields) => logger.warn(message, fields),
  });
}
