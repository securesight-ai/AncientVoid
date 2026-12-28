import { keyAction } from "./key-actions.ts";
import { noteClick, noteUse } from "./key-learning.ts";
import { onShortcutUsed, shortcut } from "./shortcut-registry.ts";
import { tApp } from "./i18n.ts";

/**
 * EPIC-P51 T51.8, umgebaut mit EPIC-P128 T128.13: ein Klick auf ein Element mit `data-shortcut="<id>"` zeigt unten
 * kurz Aktion, Taste und Sprachbeispiel, wenn der Lernstand (key-learning.ts) es für fällig hält. Es fängt keine
 * Klicks ab und weicht Bedienelementen nach oben aus. Schalter: Einstellungen → Tastatur und Sprache.
 */
const HINTS_KEY = "ancientvoid.shortcutHints";
const SPEECH_KEY = "ancientvoid.shortcutSpeech";
const HINT_MS = 3_200;
/** Nach dem Klick baut sich die Ansicht noch um (Blatt, Seitenwechsel); erst dann ist klar, wo Platz ist. */
const SETTLE_MS = 160;
const TYPING_MS = 2_000;

const flag = (key: string) => ({
  on: () => localStorage.getItem(key) !== "0",
  apply: (on: boolean) => (on ? localStorage.removeItem(key) : localStorage.setItem(key, "0")),
});
const hints = flag(HINTS_KEY);
const speech = flag(SPEECH_KEY);
export const shortcutHintsOn = hints.on;
export const applyShortcutHints = hints.apply;
export const speechHintsOn = speech.on;
export const applySpeechHints = speech.apply;

let keyboardSeen = false;
/** Tasten nur nennen, wo es eine Tastatur gibt: mit Maus oder sobald an einem Touchgerät eine benutzt wurde. */
export const keysUsable = (): boolean => keyboardSeen || !matchMedia("(pointer: coarse)").matches;
/** Der Sprachknopf weiß, ob dieses Gerät eine Erkennung hat. */
const speechUsable = (): boolean => document.querySelector('[data-nyx-fab]:not([aria-disabled="true"])') !== null;
const dictating = (): boolean => document.querySelector('[data-nyx-fab][aria-pressed="true"]') !== null;

/** Aktion, Taste und Satz, wie sie auf diesem Gerät gelten. `null`: hier gibt es nichts zu lehren. */
export function hintParts(id: string): { name: string; key: string | null; say: string | null } | null {
  const action = keyAction(id);
  const info = shortcut(id);
  if (!action || !info) return null;
  const key = keysUsable() ? info.label : null;
  const say = action.say && speechHintsOn() && speechUsable() ? tApp(action.say) : null;
  return key || say ? { name: tApp(action.name), key, say } : null;
}

let pill: HTMLDivElement | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
function hide(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  pill?.remove();
  pill = null;
}

/** Vom unteren Rand aufwärts, bis unter der Pille kein Bedienelement liegt. Findet sich nichts, bleibt sie unten. */
function place(el: HTMLElement): void {
  const zoom = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ui-zoom")) || 1;
  const blocked = () => {
    const box = el.getBoundingClientRect();
    return [0.02, 0.25, 0.5, 0.75, 0.98].some((x) =>
      [0.05, 0.5, 0.95].some((y) =>
        document.elementsFromPoint(box.left + box.width * x, box.top + box.height * y)
          .some((under) => under.closest("button, a, input, textarea, select, [role=button], .dock") !== null)));
  };
  for (let bottom = 24; bottom < (window.innerHeight * 0.7) / zoom; bottom += 16) {
    el.style.bottom = `${bottom}px`;
    if (!blocked()) return;
  }
  el.style.bottom = "24px";
}

function show(fill: (el: HTMLDivElement) => void): void {
  hide();
  const el = document.createElement("div");
  el.className = "shortcut-pill";
  el.dataset.testid = "shortcut-hint";
  el.setAttribute("role", "status");
  fill(el);
  timer = setTimeout(() => {
    pill = el;
    document.body.appendChild(el);
    place(el);
    timer = setTimeout(hide, HINT_MS);
  }, SETTLE_MS);
}

/** Dieselbe Pille für eine kurze Auskunft, etwa „Keine offene Frage“. */
export const flashNote = (text: string): void => show((el) => { el.textContent = text; });

function showHint(parts: NonNullable<ReturnType<typeof hintParts>>): void {
  show((el) => {
    const name = document.createElement("span");
    name.textContent = parts.name;
    el.append(name);
    if (parts.key) {
      const key = document.createElement("kbd");
      key.textContent = parts.key;
      el.append(key);
    }
    if (parts.say) {
      const say = document.createElement("span");
      say.className = "shortcut-pill-say";
      say.textContent = tApp(parts.key ? "app.key_phrase_or" : "app.key_phrase", { text: parts.say });
      el.append(say);
    }
  });
}

export function installShortcutHints(): () => void {
  let typedAt = -Infinity;
  const onInput = (e: Event) => {
    if (e.isTrusted) typedAt = performance.now();
  };
  const onKey = (e: KeyboardEvent) => {
    // Bildschirmtastaturen schicken keine Umschalter: Strg oder Alt kommt von einer echten Tastatur.
    if (e.ctrlKey || e.altKey || e.metaKey) keyboardSeen = true;
  };
  const onClick = (e: MouseEvent) => {
    // detail 0: per Tastatur ausgelöst, das ist kein Klick, den ein Kürzel ersetzt hätte.
    if (e.detail === 0 || !shortcutHintsOn()) return;
    const trigger = (e.target as Element | null)?.closest?.("[data-shortcut]");
    if (!trigger || trigger.matches(":disabled, [aria-disabled=true]")) return;
    const id = trigger.getAttribute("data-shortcut") ?? "";
    const parts = hintParts(id);
    if (!parts) return;
    if (noteClick(id, dictating() || performance.now() - typedAt < TYPING_MS)) showHint(parts);
  };
  const offUsed = onShortcutUsed((id) => {
    noteUse(id);
    // Nur, was schon steht: das Kürzel selbst kann gerade eine Auskunft angekündigt haben (Alt+J ohne offene Frage).
    if (pill) hide();
  });
  document.addEventListener("click", onClick, { capture: true });
  document.addEventListener("input", onInput, { capture: true });
  window.addEventListener("keydown", onKey, { capture: true });
  return () => {
    offUsed();
    document.removeEventListener("click", onClick, { capture: true });
    document.removeEventListener("input", onInput, { capture: true });
    window.removeEventListener("keydown", onKey, { capture: true });
    hide();
  };
}
