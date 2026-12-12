/**
 * EPIC-P112 T112.15 — Composition-Bindung für harness.
 */
import {
  createHarnessFeature,
  defaultHarnessDeps,
  type HarnessFeature,
  type ProbeRunner,
} from "../features/harness/index.ts";

export type { HarnessFeature, ProbeRunner };

export function wireHarness(ports?: { probeRunner?: ProbeRunner }): HarnessFeature {
  const defaults = defaultHarnessDeps();
  return createHarnessFeature({
    probeRunner: ports?.probeRunner ?? defaults.probeRunner,
  });
}
