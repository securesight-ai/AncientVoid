/** P112 — Seiten ohne Rückgabe an wire-frame verdrahten (max-lines). */
import type { FrameUse } from "./frame-providers.ts";
import { graphFeature } from "./wire-graph.ts";
import { statisticsFeature } from "./wire-statistics.ts";
import { wireMediaFeature } from "./wire-media.ts";
import { wireMockupsFeature } from "./wire-mockups.ts";
import { wireTerminalFeature } from "./wire-terminal.ts";

/** Einmal aus wirePwaFrame. */
export function wirePageFeatures(use: FrameUse): void {
  use(wireMediaFeature());
  use(wireMockupsFeature());
  use(wireTerminalFeature());
  use(statisticsFeature);
  use(graphFeature);
}
