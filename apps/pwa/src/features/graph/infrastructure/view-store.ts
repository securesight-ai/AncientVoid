import type { GalaxyViewState } from "../domain/view-state.ts";

const storageKey = (target: string) => `ancientvoid.galaxy:${target}`;

export function loadGalaxyView(target: string): GalaxyViewState | null {
  try {
    const raw = localStorage.getItem(storageKey(target));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<GalaxyViewState>;
    if (!v.camera || typeof v.camera.scale !== "number") return null;
    return {
      camera: v.camera,
      selected: typeof v.selected === "string" ? v.selected : null,
      system: typeof v.system === "string" ? v.system : null,
      twoHop: v.twoHop === true,
      groups: Array.isArray(v.groups) ? v.groups : [],
      cats: Array.isArray(v.cats) ? v.cats : [],
      deadOnly: v.deadOnly === true,
      errorOnly: v.errorOnly === true,
    };
  } catch {
    return null;
  }
}

export function saveGalaxyView(target: string, state: GalaxyViewState): void {
  try {
    localStorage.setItem(storageKey(target), JSON.stringify(state));
  } catch {
    // Privater Modus oder voller Speicher: die Karte bleibt, nur der Stand nicht.
  }
}
