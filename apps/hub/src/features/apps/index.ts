import { studioRequest } from "./infrastructure/studio.ts";
import { registerStudioRoutes } from "./presentation/studio.routes.ts";
/**
 * EPIC-P125 (ADR-0167): öffentliche Tür des Features apps — nur für Hub-Komposition und Routen.
 * Der Hub liest den Starter dieses Rechners und startet seine Einträge auf Verlangen des Menschen.
 */
import type { FastifyInstance } from "fastify";
import { DesktopApps } from "./application/desktop-apps.ts";
import type { DesktopAppsApi, LauncherIo } from "./application/ports.ts";
import { createNodeLauncherIo } from "./infrastructure/node-io.ts";
import { registerDesktopAppsRoutes } from "./presentation/apps.routes.ts";

export function defaultAppsIo(): LauncherIo {
  return createNodeLauncherIo();
}

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface AppsPorts {
  io: LauncherIo;
}

export interface AppsFeature {
  api: DesktopAppsApi;
  registerRoutes(app: FastifyInstance): void;
}

export function createAppsFeature(ports: AppsPorts): AppsFeature {
  const api = new DesktopApps(ports.io);
  return {
    api,
    registerRoutes(app) {
      registerDesktopAppsRoutes(app, { apps: api });
      registerStudioRoutes(app, studioRequest, process.env.ANCIENTVOID_STUDIO === "1");
    },
  };
}
