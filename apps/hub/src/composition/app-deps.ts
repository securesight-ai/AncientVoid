/**
 * Eingabe der App-Fabrik `createHubApp` (EPIC-P106 T106.67: aus app.ts gelöst). Zwei Hälften wegen der
 * 150-Zeilen-Grenze der Composition; jedes Feld gehört einem Feature.
 */
import type { AppDepsCore } from "./app-deps-core.ts";
import type { AppDepsFeatures } from "./app-deps-features.ts";

export type { VaultHttpRegistration } from "./app-deps-core.ts";
export interface HubAppDeps extends AppDepsCore, AppDepsFeatures {}
