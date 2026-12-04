export const THEME_KEY = "ancientvoid.theme";

export type Theme = "dark" | "light";

const listeners = new Set<(theme: Theme) => void>();

/**
 * T1.6-2: `[data-theme="light"]` has existed in app/styles/ since P0 but was
 * unreachable — index.html hardcoded `data-theme="dark"` on `<html>` and
 * nothing ever changed it. This is the first real read/write path.
 */
export function getTheme(): Theme {
  return localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
}

/** P101 T101.12: Modul-lokal statt window-CustomEvent. */
export function subscribeTheme(fn: (theme: Theme) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_KEY, theme);
  // EPIC-P34 T34.4: die Akzentfarbe gilt je Theme (appearance.ts hört darauf).
  for (const fn of listeners) fn(theme);
}
