/**
 * Chat-Fassade WP4 — die choices der Anpassen-Schublade.
 *
 * Rein gerechnet, damit die Schublade nichts erfindet: dieselben Schriften, Akzente und
 * Größen wie in der klassischen Oberfläche, hier nur als Liste bereitgestellt. Gespeichert
 * wird über den Appearance-Port der App — dasselbe Gerät, dieselbe Einstellung für beide
 * Oberflächen.
 */
export interface ChatFontChoice {
  id: string;
  label: string;
}

/** Die sechs Schriften der Oberfläche — Ids und Namen wie in `app/appearance.ts`. */
export const CHAT_FONTS: readonly ChatFontChoice[] = [
  { id: "inter", label: "Inter" },
  { id: "atkinson", label: "Atkinson Hyperlegible" },
  { id: "system-sans", label: "System Sans" },
  { id: "jetbrains-mono", label: "JetBrains Mono" },
  { id: "ibm-plex-mono", label: "IBM Plex Mono" },
  { id: "system-mono", label: "System Festbreite" },
];

/** Die Antwortlänge ist keine Optik-Einstellung; sie bleibt im Composer stehen. */
const CHAT_SCALE_MIN = 0.85;
const CHAT_SCALE_MAX = 1.3;
const CHAT_SCALE_STEP = 0.05;

export interface ChatAccentChoice {
  id: string;
  label: string;
  /** `null` = die Standardfarbe des Stylesheets (je Hell/Dunkel verschieden). */
  dark: string | null;
  light: string | null;
}

/** Die Marke zuerst, dann die weiteren Farben der klassischen Oberfläche. */
export const CHAT_ACCENTS: readonly ChatAccentChoice[] = [
  { id: "standard", label: "Standard", dark: null, light: null },
  { id: "violett", label: "Void-Violett", dark: "#b58cff", light: "#6a3cc9" },
  { id: "gruen", label: "Grün", dark: "#5ec8a0", light: "#1f7a54" },
  { id: "blau", label: "Blau", dark: "#6ea8fe", light: "#1c5bd0" },
  { id: "bernstein", label: "Bernstein", dark: "#ff9a3c", light: "#9c4d00" },
  { id: "rot", label: "Rot", dark: "#e06c5c", light: "#a3271b" },
];

/** Größen in Prozent, wie die Oberfläche sie anzeigt (85 % … 130 %). */
export function scalePercent(scale: number): number {
  return Math.round(clampScale(scale) * 100);
}

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  const stepped = Math.round(scale / CHAT_SCALE_STEP) * CHAT_SCALE_STEP;
  return Math.round(Math.min(CHAT_SCALE_MAX, Math.max(CHAT_SCALE_MIN, stepped)) * 100) / 100;
}

/** Welche vorwählbare Farbe gerade gilt — `standard`, wenn die Fläche nichts überschreibt. */
export function accentChoiceId(dark: string | null, light: string | null): string {
  if (dark === null && light === null) return "standard";
  const found = CHAT_ACCENTS.find((choice) => choice.dark === dark && choice.light === light);
  return found?.id ?? "standard";
}

/** Der Schieberegler braucht eine lückenlose Skala in Schritten. */
export function scaleSteps(): number[] {
  const steps: number[] = [];
  for (let value = CHAT_SCALE_MIN; value <= CHAT_SCALE_MAX + 1e-9; value += CHAT_SCALE_STEP) {
    steps.push(Math.round(value * 100) / 100);
  }
  return steps;
}
