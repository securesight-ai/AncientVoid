/**
 * EPIC-P106 T106.44: verdrahtet die harness-Flaehe. Die Flaehe kennt Katalog, Sonde
 * und Absagen; der eigentliche Prozess-Aufruf der Sonde liegt in ihrer infrastructure
 * und wird hier angehangen (D4: eine Fabrik, ein Pflicht-Parameter).
 */
import type { ProbeRunner } from "../features/harness/application/inventory.ts";
import { spawnProbeRunner } from "../features/harness/infrastructure/probe-runner.ts";

export interface HarnessFeature {
  probeRunner: ProbeRunner;
}

export function createHarnessFeature(ports: { probeRunner?: ProbeRunner }): HarnessFeature {
  return { probeRunner: ports.probeRunner ?? spawnProbeRunner() };
}
