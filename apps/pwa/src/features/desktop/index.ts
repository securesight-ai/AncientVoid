import type { DesktopClient } from "./application/ports.ts";
import { DesktopPage, setDesktopApi } from "./presentation/DesktopPage.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface DesktopFeatureDeps {
  api: DesktopClient;
}

export interface DesktopFeature {
  DesktopPage: typeof DesktopPage;
}

export function createDesktopFeature(deps: DesktopFeatureDeps): DesktopFeature {
  setDesktopApi(deps.api);
  return { DesktopPage };
}
