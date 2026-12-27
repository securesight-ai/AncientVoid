/**
 * EPIC-P125 (ADR-0167) — Composition verdrahtet die apps-Tür (D4): der Starter dieses Rechners,
 * gelesen und gestartet über die Bindungen der Tür.
 */
import { createAppsFeature, defaultAppsIo, type AppsFeature } from "../features/apps/index.ts";

export function wireApps(): AppsFeature {
  return createAppsFeature({ io: defaultAppsIo() });
}
