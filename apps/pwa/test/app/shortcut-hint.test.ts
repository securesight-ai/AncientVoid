import { afterEach, describe, expect, it, vi } from "vitest";
import { installShortcutHints } from "../../src/app/shortcut-hint.ts";
import { registerShortcut } from "../../src/app/shortcut-registry.ts";

/**
 * Kürzel-Hinweise „nach und nach“ (Nutzerauftrag 20.12.2026, PR #1496): Die Pill kommt beim
 * 1., 4. und 10. Klick auf dieselbe Aktion. Hat der Mensch das Kürzel schon benutzt, ruht sie
 * bis zum Reload. Die E2E (shortcuts.spec) deckt Klick 1–3; die Staffel selbst steht hier.
 */

class FakeElement {
  dataset: Record<string, string> = {};
  className = "";
  textContent = "";
  removed = false;
  private readonly attrs = new Map<string, string>();
  constructor(private readonly parent: FakeElement | null = null) {}
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }
  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }
  attr(name: string, value: string): this {
    this.attrs.set(name, value);
    return this;
  }
  /** Nur die zwei gesperrten Zustände, die der Hinweis prüft („:disabled, [aria-disabled=true]“). */
  matches(): boolean {
    return this.attrs.has("disabled") || this.attrs.get("aria-disabled") === "true";
  }
  closest(selector: string): FakeElement | null {
    const name = selector.replace(/^\[|\]$/g, "");
    for (let el: FakeElement | null = this; el; el = el.parent) if (el.attrs.has(name)) return el;
    return null;
  }
  remove(): void {
    this.removed = true;
  }
}

/** Ein window für die ganze Datei: Der Keydown-Versender der Registry installiert sich nur einmal. */
const listeners: Record<string, (e: unknown) => void> = {};
const fakeWindow = {
  addEventListener(type: string, fn: (e: unknown) => void) {
    listeners[type] = fn;
  },
  setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
  clearTimeout: (id: number | undefined) => clearTimeout(id),
};
const storage = new Map<string, string>();
let clicks: (e: { target: FakeElement }) => void = () => {};
const pills: FakeElement[] = [];
const body: FakeElement = Object.assign(new FakeElement(), {
  appendChild(child: FakeElement) {
    pills.push(child);
  },
});
let offs: Array<() => void> = [];

function setup() {
  storage.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  });
  vi.stubGlobal("window", fakeWindow);
  vi.stubGlobal("Element", FakeElement);
  vi.stubGlobal("HTMLElement", class {}),
  vi.stubGlobal("HTMLTextAreaElement", class {}),
  vi.stubGlobal("HTMLInputElement", class {});
  vi.stubGlobal("document", {
    addEventListener: (type: string, fn: (e: { target: FakeElement }) => void) => {
      if (type === "click") clicks = fn;
    },
    removeEventListener: (type: string) => {
      if (type === "click") clicks = () => {};
    },
    createElement: () => new FakeElement(),
    body,
  });
  offs.push(installShortcutHints());
}

/** Klick auf ein Element innerhalb eines Trägers mit diesem Kürzel; zählt die frisch gezeigte Pill. */
function click(id: string, trigger: FakeElement = new FakeElement().attr("data-shortcut", id)): boolean {
  pills.length = 0;
  clicks({ target: new FakeElement(trigger) });
  return pills.length === 1;
}

afterEach(() => {
  for (const off of offs.splice(0)) off();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Kürzel-Hinweise kommen beim 1., 4. und 10. Klick (PR #1496)", () => {
  it("die Staffel je Aktion — dazwischen und danach bleibt es still", () => {
    setup();
    const shown = new Set<number>();
    for (let count = 1; count <= 11; count++) if (click("command.toggle")) shown.add(count);
    expect([...shown]).toEqual([1, 4, 10]);
  });

  it("die Pill zeigt die Kombination und verschwindet nach zwei Sekunden", () => {
    vi.useFakeTimers();
    setup();
    expect(click("files.toggle")).toBe(true);
    const pill = pills[0]!;
    expect(pill.textContent).toBe("Strg+Umschalt+E");
    expect(pill.removed).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(pill.removed).toBe(true);
  });

  it("ein benutztes Kürzel ruht bis zum Reload", () => {
    setup();
    const off = registerShortcut("files.toggle", (e: Event) => e.preventDefault());
    expect(click("files.toggle")).toBe(true);
    listeners.keydown!({ key: "E", code: "KeyE", ctrlKey: true, shiftKey: true, target: {}, defaultPrevented: false, isComposing: false, preventDefault() { this.defaultPrevented = true; } });
    off();
    expect(click("files.toggle")).toBe(false);
    expect(click("command.toggle"), "andere Aktion ist nicht gemeint").toBe(true);
  });

  it("gesperrte Aktionen und ein abgeschaltetes Hinweis-Setting bleiben still", () => {
    setup();
    expect(click("command.toggle", new FakeElement().attr("data-shortcut", "command.toggle").attr("aria-disabled", "true"))).toBe(false);
    expect(click("command.toggle", new FakeElement().attr("data-shortcut", "command.toggle").attr("disabled", ""))).toBe(false);
    storage.set("ancientvoid.shortcutHints", "0");
    expect(click("command.toggle")).toBe(false);
  });

  it("ohne Kürzel bleibt still; Abmelden beendet den Lauscher", () => {
    setup();
    expect(click("ohne-kürzel")).toBe(false);
    for (const off of offs.splice(0)) off();
    expect(click("command.toggle")).toBe(false);
  });
});
