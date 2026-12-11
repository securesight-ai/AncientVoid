/**
 * Composition: der Hub-Boot in fünf benannten Stufen (EPIC-P106 T106.67, ersetzt `legacy.ts`).
 * Plattform → Sessions → Dienste → App → Lebenszyklus. Jede Stufe liest nur die vorherigen Ergebnisse
 * als Argumente; es gibt kein Objekt, das alle Dienste trägt und überall hin gereicht wird.
 * main.ts ruft `wireHub()` und fährt die Listen mit startAll/stopAll.
 */
import type { FastifyInstance } from "fastify";
import { bootRuntime } from "./runtime.ts";
import { bootPlatform } from "./boot-platform.ts";
import { bootSessions } from "./boot-sessions.ts";
import { bootServices } from "./boot-services.ts";
import { bootApp } from "./boot-app.ts";
import { bootLifecycle } from "./boot-lifecycle.ts";
import type { Startable, Stoppable } from "./lifecycle.ts";

/** Ergebnis von wireHub — main startet/stoppt über startAll/stopAll. */
export interface HubComposition {
  startup: Startable[];
  shutdown: Stoppable[];
  /** Die gebaute App (nicht gestartet) — z. B. für den Routen-Snapshot (EPIC-P106 T106.2). */
  app: FastifyInstance;
}

export async function wireHub(): Promise<HubComposition> {
  const rt = await bootRuntime();
  const platform = await bootPlatform(rt);
  const sessions = await bootSessions(rt, platform);
  const services = await bootServices(rt, platform, sessions);
  const app = await bootApp(rt, platform, sessions, services);
  return { ...bootLifecycle(rt, platform, sessions, services, app), app };
}
