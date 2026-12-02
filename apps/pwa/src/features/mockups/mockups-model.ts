import type { Breakpoint, DesignPlan, MockupFidelity, MockupScreen, ScreenFile } from "@ancientvoid/contracts";

/**
 * EPIC-P99 (ADR-0143): reine Logik der Entwürfe-Seite — Geräte, Einpassen, Dateiwahl.
 * Kernregel (AC-P99-2): das Iframe bekommt die **echte** CSS-Breite des Geräts; nur die Anzeige
 * wird skaliert, damit Medienabfragen des Entwurfs die Gerätebreite auswerten.
 */
export const WIDTH_MIN = 280;
export const WIDTH_MAX = 1920;
export const CUSTOM_DEVICE = "custom";

export interface DeviceSize {
  name: string;
  width: number;
  height: number;
}

export const clampWidth = (n: number): number => (Number.isFinite(n) ? Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, Math.round(n))) : WIDTH_MIN);

/** Gerät in Hoch- oder Querformat; „Quer“ tauscht Breite und Höhe. */
export function oriented(bp: Pick<Breakpoint, "name" | "width" | "height">, landscape: boolean): DeviceSize {
  const [w, h] = landscape ? [Math.max(bp.width, bp.height), Math.min(bp.width, bp.height)] : [Math.min(bp.width, bp.height), Math.max(bp.width, bp.height)];
  return { name: bp.name, width: w, height: h };
}

/** Anzeigemaßstab: nie vergrößern, nie unter 10 %; ohne Platzangabe 1. */
export function fitScale(deviceWidth: number, available: number): number {
  if (!(available > 0) || !(deviceWidth > 0)) return 1;
  return Math.max(0.1, Math.min(1, available / deviceWidth));
}

export function variantsOf(screen: MockupScreen): string[] {
  return [...new Set(screen.files.map((f) => f.variant))].sort();
}

/** Datei für Variante und Fassung; fehlt die Fassung, die andere (lo vor hi) — nie nichts, solange es eine Datei gibt. */
export function screenFile(screen: MockupScreen, variant: string, fidelity: MockupFidelity): ScreenFile | null {
  const own = screen.files.filter((f) => f.variant === variant);
  return own.find((f) => f.fidelity === fidelity) ?? own.find((f) => f.fidelity === "lo") ?? own[0] ?? null;
}

export function fidelitiesOf(screen: MockupScreen, variant: string): MockupFidelity[] {
  return [...new Set(screen.files.filter((f) => f.variant === variant).map((f) => f.fidelity))].sort();
}

/** Gewählte Variante: Entscheidung vor Vorgabe „a“ vor erster vorhandener. */
export function defaultVariant(plan: DesignPlan, screen: MockupScreen): string {
  const decided = plan.decision?.variants[screen.id];
  const all = variantsOf(screen);
  if (decided && all.includes(decided)) return decided;
  return all.includes("a") ? "a" : (all[0] ?? "a");
}

/** Pfad der Datei relativ zu `docs/mockups/<id>/`, wie ihn die Render-Route erwartet. */
export const renderPath = (file: ScreenFile): string => file.path;
