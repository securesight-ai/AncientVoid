/**
 * Composition: Start- und Stopp-Listen (aus legacy.ts gelöst, EPIC-P106 T106.67).
 */
import { httpThenDb, type Startable, type Stoppable } from "./lifecycle.ts";
import { getReleaseHubPidLock } from "./runtime.ts";

import type { FastifyInstance } from "fastify";
import type { Platform, Runtime } from "./boot-platform.ts";
import type { SessionStack } from "./boot-sessions.ts";
import type { Services } from "./boot-services.ts";

export function bootLifecycle(rt: Runtime, p: Platform, s: SessionStack, v: Services, app: FastifyInstance) {
  const { config, dataDir, logger } = rt;
  const { accessFile, access, db, runner } = p;
  const { sessions } = s;
  const { media, accessWatch, player, browser, team, automationStart, automationStop, integrationStart, integrationStop, transcriptSearch, mainSyncScheduler } = v;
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
  ];

  const shutdown: Stoppable[] = [
    {
      name: "pidLock",
      stop: async () => {
        await getReleaseHubPidLock()?.();
      },
    },
    ...httpThenDb(app, () => { db.close(); }, logger.warn),
    {
      name: "teamListener",
      stop: async () => {
        await team.listener?.close().catch(() => undefined);
      },
    },
    {
      name: "sessions",
      stop: async () => {
        // tmux workers outlive the hub: a planned restart keeps them running and
        // the next start takes them over instead of stopping every session.
        const keepWorkers = runner.kind === "tmux";
        logger.info("stopping hub", { keepWorkers });
        await sessions.shutdown({ keepWorkers }).catch(() => undefined);
      },
    },
    {
      name: "browser",
      stop: async () => {
        await browser.closeAll().catch(() => undefined);
      },
    },
    { name: "mainSyncScheduler", stop: () => { mainSyncScheduler.stop(); } },
    ...integrationStop,
    ...automationStop,
    { name: "accessWatch", stop: () => { accessWatch?.stop(); } },
    { name: "accessFile", stop: () => { accessFile.stop(); } },
    { name: "access", stop: () => { access.stop(); } },
    { name: "transcriptRefresh", stop: () => { transcriptSearch.stop(); } },
  ];

  return { startup, shutdown };
}
