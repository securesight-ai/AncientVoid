/**
 * Composition: Start- und Stopp-Listen (aus legacy.ts gelöst, EPIC-P106 T106.67).
 */
import { closeBounded, httpThenDb, type Startable, type Stoppable } from "./lifecycle.ts";
import { getReleaseHubPidLock } from "./runtime.ts";

import type { FastifyInstance } from "fastify";
import type { Platform, Runtime } from "./boot-platform.ts";
import type { SessionStack } from "./boot-sessions.ts";
import type { Services } from "./boot-services.ts";
import { wireFabricTicker } from "./fabric.ts";

/**
 * Frist für den Stopp der Sessions (BUG-0398): je Session `adapter.stop` (SIGTERM/SIGKILL — Millisekunden),
 * Workspace-Dienste (SIGTERM, 3 s Gnade, SIGKILL — je sturer Dienst bis 5 s), Worktree-Abbau und
 * Statusmeldung, alle nacheinander. Das ist Arbeit, kein Close-Frame: das Fünffache der Schließ-Frist.
 */
const SESSIONS_STOP_FRIST_MS = 10_000;

/**
 * Stopp-Schritt `sessions`: tmux workers outlive the hub — a planned restart keeps them running and
 * the next start takes them over instead of stopping every session.
 */
export function sessionsStop(
  runner: Pick<Platform["runner"], "kind">,
  sessions: Pick<SessionStack["sessions"], "shutdown">,
  logger: Pick<Runtime["logger"], "info" | "warn">,
): Stoppable {
  return closeBounded(
    "sessions",
    () => {
      const keepWorkers = runner.kind === "tmux";
      logger.info("stopping hub", { keepWorkers });
      return sessions.shutdown({ keepWorkers });
    },
    logger.warn,
    SESSIONS_STOP_FRIST_MS,
  );
}

export function bootLifecycle(rt: Runtime, p: Platform, s: SessionStack, v: Services, app: FastifyInstance) {
  const { config, dataDir, logger } = rt;
  const { accessFile, access, db, runner, fabric } = p;
  const fabricTicker = wireFabricTicker({ fabric, log: (line) => logger.info(line) });
  const { media, sttEngine, accessWatch, player, browser, team, automationStart, automationStop, integrationStart, integrationStop, transcriptSearch, mainSyncScheduler } = v;
  const listen = config.server.host === "127.0.0.1" && process.env.ANCIENTVOID_EXPOSE === "1"
    ? "0.0.0.0"
    : config.server.host;

  // Start-Reihenfolge (vorwärts); Stopp-Liste ist so gebaut, dass stopAll
  // (umgekehrt) die bisherige Shutdown-Reihenfolge ergibt.
  const startup: Startable[] = [
    {
      name: "http",
      start: async () => {
        await app.listen({ port: config.server.port, host: listen });
      },
    },
    ...automationStart,
    { name: "fabricTicker", start: () => { fabricTicker.start(); } },
    ...integrationStart,
    { name: "accessWatch", start: () => { accessWatch?.start(); } },
    {
      name: "mainSyncScheduler",
      start: () => {
        mainSyncScheduler.start();
        void mainSyncScheduler.tick(); // Nachholen beim Start (§3.4) — kein persistenter Timer-Zustand (K7)
      },
    },
    {
      name: "announce",
      start: () => {
        logger.info("listening", { host: config.server.host, port: config.server.port, dataDir });
        const resumed = media?.resume() ?? 0;
        if (resumed) logger.info("media jobs resumed", { count: resumed });
        if (config.server.host === "127.0.0.1" && !process.env.ANCIENTVOID_EXPOSE) {
          logger.info("bound to loopback — expose via tailscale serve, never via public bind");
        }
      },
    },
    ...player.startup,
    { name: "sttEngine", start: () => { sttEngine.start(); } },
  ];

  const shutdown: Stoppable[] = [
    {
      name: "pidLock",
      stop: async () => {
        await getReleaseHubPidLock()?.();
      },
    },
    ...httpThenDb(app, () => { db.close(); }, logger.warn),
    closeBounded("teamListener", () => team.listener?.close(), logger.warn),
    sessionsStop(runner, s.sessions, logger),
    // BUG-0494: vor den Sessions, damit „gestoppt“ noch in ihren Ereignisstrom geht.
    closeBounded("actions", () => app.stopActions?.(), logger.warn, 5_000),
    {
      name: "browser",
      stop: async () => {
        await browser.closeAll().catch(() => undefined);
      },
    },
    { name: "mainSyncScheduler", stop: () => { mainSyncScheduler.stop(); } },
    closeBounded("sttEngine", () => sttEngine.stop(), logger.warn, 4_000),
    ...integrationStop,
    ...automationStop,
    { name: "fabricTicker", stop: () => { fabricTicker.stop(); } },
    { name: "accessWatch", stop: () => { accessWatch?.stop(); } },
    { name: "accessFile", stop: () => { accessFile.stop(); } },
    { name: "access", stop: () => { access.stop(); } },
    { name: "transcriptRefresh", stop: () => { transcriptSearch.stop(); } },
  ];

  return { startup, shutdown };
}
