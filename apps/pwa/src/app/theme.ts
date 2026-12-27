export const THEME_KEY = "ancientvoid.theme";

export type Theme = "dark" | "light";
/** `auto` folgt der Systemvorgabe des Geräts; `light`/`dark` ist die ausdrückliche Wahl. */
export type ThemePreference = "auto" | "light" | "dark";

const listeners = new Set<(theme: Theme) => void>();

/**
 * T1.6-2: `[data-theme="light"]` has existed in app/styles/ since P0 but was
 * unreachable — index.html hardcoded `data-theme="dark"` on `<html>` and
 * nothing ever changed it. This is the first real read/write path.
 *
 * Chat-Fassade WP2: eine Vorgabe, zwei Oberflächen. Gespeichert wird die **Vorgabe**
 * (`auto | light | dark`), nicht das gerade sichtbare Theme — sonst würde ein Systemwechsel
 * die Entscheidung eines Menschen überschreiben. Alte Werte (`dark`, `light`) bleiben, wie
 * sie sind; ein Gerät ohne eigenen Wert folgt neu der Systemvorgabe. Testumgebungen ohne
 * `matchMedia` bleiben beim bisherigen Standard `dark`.
 */
function media(): MediaQueryList | null {
  const g = globalThis as { matchMedia?: (query: string) => MediaQueryList };
  return typeof g.matchMedia === "function" ? g.matchMedia("(prefers-color-scheme: light)") : null;
}

function preference(): ThemePreference {
  const raw = localStorage.getItem(THEME_KEY);
  return raw === "light" || raw === "dark" || raw === "auto" ? raw : "auto";
}

export function getThemePreference(): ThemePreference {
  return preference();
}

export function effectiveTheme(pref: ThemePreference): Theme {
  if (pref !== "auto") return pref;
  return media()?.matches === true ? "light" : "dark";
}

export function getTheme(): Theme {
  return effectiveTheme(preference());
}

/** P101 T101.12: Modul-lokal statt window-CustomEvent. */
export function subscribeTheme(fn: (theme: Theme) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Setzt `[data-theme]` ohne zu speichern — für den Start vor dem ersten Paint. */
export function paintTheme(): void {
  document.documentElement.dataset.theme = getTheme();
}

function publish(): void {
  for (const fn of listeners) fn(getTheme());
}

/** Drückt die Vorgabe weg und malt neu; der gespeicherte Wert ist die Vorgabe selbst. */
function setPreference(pref: ThemePreference): void {
  localStorage.setItem(THEME_KEY, pref);
  document.documentElement.dataset.theme = effectiveTheme(pref);
  publish();
}

export function applyThemePreference(pref: ThemePreference): void {
  setPreference(pref);
}

/** Ausdrückliche Wahl eines Menschen (System aus) — die klassische Oberfläche und Tests. */
export function applyTheme(theme: Theme): void {
  setPreference(theme);
}

let watchingSystem = false;

/** Einmal beim Start: bei `auto` folgt die Seite der Systemvorgabe, ohne Nachladen. */
export function watchSystemTheme(): void {
  if (watchingSystem) return;
  const mq = media();
  if (!mq) return;
  watchingSystem = true;
  mq.addEventListener("change", () => {
    if (preference() !== "auto") return;
    document.documentElement.dataset.theme = getTheme();
    publish();
  });
}
