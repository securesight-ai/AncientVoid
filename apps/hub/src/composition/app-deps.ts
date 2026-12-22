/**
 * Eingabe der App-Fabrik `createHubApp` (EPIC-P106 T106.67: aus app.ts gelöst). Zwei Hälften wegen der
 * 150-Zeilen-Grenze der Composition; jedes Feld gehört einem Feature.
 *
 * T112.116: jeder Dienst ist ein Pflichtfeld. Wer ihn nicht verdrahtet, übergibt `disabled(name)` aus
 * `composition/disabled/` — das laute Null-Objekt. Aus der App wird nie still eine Route-Gruppe ausgelassen.
 *
 * T112.134: Auch die übrigen Felder sind Pflicht, außer „nicht konfiguriert“ ist ein echter Zustand (steht
 * am Feld) oder eine Test-Schnittstelle, die die Produktion nie setzt (`ttsFetch`, `inferenceFetch`, `probeRunner`,
 * `logStream` — steht am Feld). Kein Feld, das niemand setzt; kein Default in der Fabrik, der eine fehlende
 * Verdrahtung versteckt.
 */
import type { AppDepsCore } from "./app-deps-core.ts";
import type { AppDepsFeatures } from "./app-deps-features.ts";
import type { SERVICE_FIELDS } from "./app-deps-fields.ts";
import { isDisabled } from "./disabled/unavailable.ts";

export type { VaultHttpRegistration } from "./app-deps-core.ts";
export interface HubAppDeps extends AppDepsCore, AppDepsFeatures {}

/** Die Eingabe, wie die Routen-Gruppen sie lesen: ein abgeschalteter Dienst fehlt (und die Gruppe antwortet 501). */
export type LiveDeps = Omit<HubAppDeps, (typeof SERVICE_FIELDS)[number]> & Partial<Pick<HubAppDeps, (typeof SERVICE_FIELDS)[number]>>;

export function liveDeps(deps: HubAppDeps): LiveDeps {
  return Object.fromEntries(Object.entries(deps).filter(([, value]) => !isDisabled(value))) as LiveDeps;
}
