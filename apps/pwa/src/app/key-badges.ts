import { CATALOG } from "./shortcut-registry.ts";

/**
 * EPIC-P128 T128.13: „Kürzel an Knöpfen“, ab Werk aus. Die Beschriftung kommt als Regel je Kürzel aus dem Katalog,
 * gezeichnet an jedem Element mit `data-shortcut`; kein Knopf muss davon wissen.
 */
export type KeyBadges = "off" | "alt" | "always";
const KEY = "ancientvoid.shortcutBadges";
const HOLD_MS = 400;

export function keyBadges(): KeyBadges {
  const saved = localStorage.getItem(KEY);
  return saved === "alt" || saved === "always" ? saved : "off";
}

const paint = (on: boolean) => document.documentElement.toggleAttribute("data-keys", on);

export function applyKeyBadges(next: KeyBadges): void {
  if (next === "off") localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, next);
  paint(next === "always");
}

export function installKeyBadges(): void {
  const sheet = new CSSStyleSheet();
  for (const { id, label, scope, localOnly } of CATALOG) {
    // „Alt⇧N“: am Knopf ist wenig Platz.
    if (scope === "global" && !localOnly) sheet.insertRule(`[data-keys] [data-shortcut="${id}"]:not(:disabled)::after { content: ${JSON.stringify(label.replace("+Umschalt+", "⇧"))}; }`);
  }
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  paint(keyBadges() === "always");

  let timer: ReturnType<typeof setTimeout> | null = null;
  let held = false;
  const release = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (held) paint(keyBadges() === "always");
    held = false;
  };
  window.addEventListener("keydown", (e) => {
    // Nur Alt allein: jede weitere Taste ist eine Kombination, auch Alt+Tab.
    if (e.key !== "Alt" || e.ctrlKey || e.shiftKey || e.metaKey) return release();
    if (e.repeat || timer || held || keyBadges() !== "alt") return;
    timer = setTimeout(() => {
      timer = null;
      held = true;
      paint(true);
    }, HOLD_MS);
  }, { capture: true });
  window.addEventListener("keyup", (e) => {
    // Sonst springt der Fokus beim Loslassen in die Menüleiste des Browsers.
    if (e.key === "Alt" && held) e.preventDefault();
    release();
  }, { capture: true });
  window.addEventListener("blur", release);
  document.addEventListener("visibilitychange", release);
}
