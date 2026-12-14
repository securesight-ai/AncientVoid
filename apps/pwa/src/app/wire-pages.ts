/** P112 — Seiten ohne Rückgabe an wire-frame verdrahten (max-lines). */
import { wireMediaFeature } from "./wire-media.ts";
import { wireMockupsFeature } from "./wire-mockups.ts";
import { wireTerminalFeature } from "./wire-terminal.ts";

/** Einmal aus wirePwaFrame. */
export function wirePageFeatures(): void {
  wireMediaFeature();
  wireMockupsFeature();
  wireTerminalFeature();
}
