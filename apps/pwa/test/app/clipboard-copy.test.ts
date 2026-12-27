import type { Mock } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * BUG-0478: Alle Kopierwege der App laufen über `navigator.clipboard.writeText`. Fehlt die
 * API (unsicherer Kontext) oder lehnt sie ab (Handy ohne Fokus), ging nichts mehr zu
 * kopieren. Jetzt schreibt nach einem Retry der alte Weg über eine Area — im selben Tipp.
 *
 * `document` und `navigator` stehen vor dem Import: Das Modul liest sie beim Aufruf, ein
 * statischer Import hätte sie vor den Stubs (write-tests: DOM vor dem Import stubben).
 */

type Area = {
  className: string;
  value: string;
  setAttribute: (name: string, value: string) => void;
  focus: () => void;
  select: () => void;
  setSelectionRange: (from: number, to: number) => void;
  remove: () => void;
};

const made: Area[] = [];
const appended: Area[] = [];
const removed: Area[] = [];
const focus = vi.fn();
/** Der Fokus der Area selbst — vor `select()`, ohne die Seite zu scrollen. */
const areaFocus = vi.fn();
/** Was der Area gesetzt wurde — `readonly` hält auf dem Handy die Tastatur zu. */
const attributes: [string, string][] = [];
let execCommand: Mock<() => boolean>;

function stubDocument(copyResult: boolean | Error) {
  made.length = 0;
  appended.length = 0;
  removed.length = 0;
  execCommand = vi.fn(() => {
    if (copyResult instanceof Error) throw copyResult;
    return copyResult;
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      createElement: () => {
        const area: Area = {
          className: "",
          value: "",
          setAttribute: (name: string, value: string) => void attributes.push([name, value]),
          focus: areaFocus,
          select: () => undefined,
          setSelectionRange: () => undefined,
          remove: () => void removed.push(area),
        };
        made.push(area);
        return area;
      },
      body: { appendChild: (area: Area) => void appended.push(area) },
      get activeElement() {
        return { focus };
      },
      execCommand,
    },
  });
}

function stubClipboard(writeText?: () => Promise<void>) {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: writeText ? { clipboard: { writeText } } : {},
  });
}

const realDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
const realNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
afterEach(() => {
  for (const [name, real] of [["document", realDocument], ["navigator", realNavigator]] as const) {
    if (real) Object.defineProperty(globalThis, name, real);
    else delete (globalThis as Record<string, unknown>)[name];
  }
});

beforeEach(() => {
  focus.mockClear();
  areaFocus.mockClear();
  attributes.length = 0;
  stubDocument(true);
});

const rejected = () =>
  vi.fn(async () => {
    throw new DOMException("Document is not focused.", "NotAllowedError");
  });

describe("copyTextIntoSystem (BUG-0478)", () => {
  it("geht die Clipboard-API, bleibt der Rückfall unbenutzt", async () => {
    const writeText = vi.fn(async () => undefined);
    stubClipboard(writeText);
    const fallback = vi.fn(() => true);
    const { copyTextIntoSystem } = await import("../../src/app/clipboard-copy.ts");
    await expect(copyTextIntoSystem("TEXT", fallback)).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(fallback).not.toHaveBeenCalled();
  });

  it("fehlt die Clipboard-API, schreibt der Rückfall", async () => {
    stubClipboard();
    const fallback = vi.fn(() => true);
    const { copyTextIntoSystem } = await import("../../src/app/clipboard-copy.ts");
    await expect(copyTextIntoSystem("TEXT", fallback)).resolves.toBe(true);
    expect(fallback).toHaveBeenCalledWith("TEXT");
  });

  it("lehnt die Clipboard-API auch nach dem Retry ab, schreibt der Rückfall", async () => {
    const writeText = rejected();
    stubClipboard(writeText);
    const fallback = vi.fn(() => true);
    const { copyTextIntoSystem } = await import("../../src/app/clipboard-copy.ts");
    await expect(copyTextIntoSystem("TEXT", fallback)).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(fallback).toHaveBeenCalledWith("TEXT");
  });

  it("versagt auch der Rückfall, bleibt es ehrlich false", async () => {
    stubClipboard(rejected());
    const { copyTextIntoSystem } = await import("../../src/app/clipboard-copy.ts");
    await expect(copyTextIntoSystem("TEXT", () => false)).resolves.toBe(false);
  });
});

describe("Rückfall über eine Area (BUG-0478)", () => {
  it("schreibt den Text über die Area, entfernt sie wieder und gibt den Fokus zurück", async () => {
    stubClipboard(rejected());
    const { copyTextIntoSystem } = await import("../../src/app/clipboard-copy.ts");
    await expect(copyTextIntoSystem("ZEILE 1\nZEILE 2")).resolves.toBe(true);
    const area = made[0]!;
    expect(area.value).toBe("ZEILE 1\nZEILE 2");
    // Readonly: auf dem Handy geht sonst die Tastatur auf.
    expect(area.className).toBe("copy-fallback");
    expect(attributes).toEqual([["readonly", ""]]);
    expect(appended).toEqual([area]);
    expect(execCommand).toHaveBeenCalledWith("copy");
    expect(removed).toEqual([area]);
    // Erst die Area (ohne Sprung der Seite), am Ende der Fokus zurück beim Feld.
    expect(areaFocus).toHaveBeenCalledWith({ preventScroll: true });
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(areaFocus.mock.invocationCallOrder[0]).toBeLessThan(focus.mock.invocationCallOrder[0]!);
  });

  it("ohne execCommand (sehr alter Browser) bleibt es false, die Area verschwindet", async () => {
    stubClipboard();
    const { copyTextIntoSystem } = await import("../../src/app/clipboard-copy.ts");
    stubDocument(new Error("execCommand is not a function"));
    await expect(copyTextIntoSystem("TEXT")).resolves.toBe(false);
    expect(removed).toHaveLength(1);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});
