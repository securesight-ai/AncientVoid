import { describe, expect, it } from "vitest";
import {
  encodeLetter,
  encodeSpecialKey,
  transformInput,
  type KeyModifiers,
} from "../../../src/features/terminal/domain/terminal-keys.ts";

const NORMAL = { applicationCursorKeys: false };
const APP_CURSOR = { applicationCursorKeys: true };
const NO_MODS: KeyModifiers = { ctrl: false, alt: false };
const CTRL: KeyModifiers = { ctrl: true, alt: false };
const ALT: KeyModifiers = { ctrl: false, alt: true };
const CTRL_ALT: KeyModifiers = { ctrl: true, alt: true };

/** ADR-0087 Nachtrag 2026-11-28: Nutzerreport — auf dem Handy fehlen Pfeil-
 * und Kontrolletasten, Navigation in Shell/TUI geht nicht. Die Leiste
 * kodiert Sonder- und Navigationstasten als Terminal-Escape-Sequenzen. */
describe("encodeSpecialKey (Escape-Sequenzen der Tastenleiste)", () => {
  it("einfache Tasten: esc, tab, enter, bksp", () => {
    expect(encodeSpecialKey("esc", NORMAL, NO_MODS)).toBe("\x1b");
    expect(encodeSpecialKey("tab", NORMAL, NO_MODS)).toBe("\t");
    expect(encodeSpecialKey("enter", NORMAL, NO_MODS)).toBe("\r");
    expect(encodeSpecialKey("bksp", NORMAL, NO_MODS)).toBe("\x7f");
  });

  it("Pfeiltasten: CSI im Normalmodus, SS3 bei Application-Cursor-Keys", () => {
    expect(encodeSpecialKey("up", NORMAL, NO_MODS)).toBe("\x1b[A");
    expect(encodeSpecialKey("down", NORMAL, NO_MODS)).toBe("\x1b[B");
    expect(encodeSpecialKey("right", NORMAL, NO_MODS)).toBe("\x1b[C");
    expect(encodeSpecialKey("left", NORMAL, NO_MODS)).toBe("\x1b[D");
    expect(encodeSpecialKey("up", APP_CURSOR, NO_MODS)).toBe("\x1bOA");
    expect(encodeSpecialKey("left", APP_CURSOR, NO_MODS)).toBe("\x1bOD");
  });

  it("Home/End folgen demselben Modus-Wechsel", () => {
    expect(encodeSpecialKey("home", NORMAL, NO_MODS)).toBe("\x1b[H");
    expect(encodeSpecialKey("end", NORMAL, NO_MODS)).toBe("\x1b[F");
    expect(encodeSpecialKey("home", APP_CURSOR, NO_MODS)).toBe("\x1bOH");
    expect(encodeSpecialKey("end", APP_CURSOR, NO_MODS)).toBe("\x1bOF");
  });

  it("Tilde-Tasten sind modusunabhängig", () => {
    expect(encodeSpecialKey("ins", NORMAL, NO_MODS)).toBe("\x1b[2~");
    expect(encodeSpecialKey("del", NORMAL, NO_MODS)).toBe("\x1b[3~");
    expect(encodeSpecialKey("pgup", NORMAL, NO_MODS)).toBe("\x1b[5~");
    expect(encodeSpecialKey("pgdn", NORMAL, NO_MODS)).toBe("\x1b[6~");
  });

  it("Modifikatoren: Pfeile/Home/End als CSI 1;{mod} (nie SS3)", () => {
    expect(encodeSpecialKey("right", NORMAL, CTRL)).toBe("\x1b[1;5C");
    expect(encodeSpecialKey("up", APP_CURSOR, CTRL)).toBe("\x1b[1;5A");
    expect(encodeSpecialKey("right", NORMAL, ALT)).toBe("\x1b[1;3C");
    expect(encodeSpecialKey("right", NORMAL, CTRL_ALT)).toBe("\x1b[1;7C");
    expect(encodeSpecialKey("home", NORMAL, CTRL)).toBe("\x1b[1;5H");
    expect(encodeSpecialKey("end", APP_CURSOR, ALT)).toBe("\x1b[1;3F");
  });

  it("Modifikatoren auf Tilde-Tasten", () => {
    expect(encodeSpecialKey("del", NORMAL, CTRL)).toBe("\x1b[3;5~");
    expect(encodeSpecialKey("pgup", NORMAL, ALT)).toBe("\x1b[5;3~");
  });

  it("Alt+Backspace (Wort löschen in Readline)", () => {
    expect(encodeSpecialKey("bksp", NORMAL, ALT)).toBe("\x1b\x7f");
  });
});

describe("encodeLetter (Sticky-Modifikatoren auf Buchstaben)", () => {
  it("Ctrl kodiert den Buchstaben als Control-Zeichen", () => {
    expect(encodeLetter("c", CTRL)).toBe("\x03");
    expect(encodeLetter("d", CTRL)).toBe("\x04");
    expect(encodeLetter("l", CTRL)).toBe("\x0c");
    expect(encodeLetter("r", CTRL)).toBe("\x12");
    expect(encodeLetter("w", CTRL)).toBe("\x17");
    expect(encodeLetter("u", CTRL)).toBe("\x15");
  });

  it("Alt stellt ESC vor den Buchstaben; Ctrl+Alt kombiniert", () => {
    expect(encodeLetter("b", ALT)).toBe("\x1bb");
    expect(encodeLetter("f", ALT)).toBe("\x1bf");
    expect(encodeLetter("c", CTRL_ALT)).toBe("\x1b\x03");
  });

  it("Großbuchstaben landen auf demselben Control-Code", () => {
    expect(encodeLetter("C", CTRL)).toBe("\x03");
  });

  it("ohne Modifikator bleibt der Buchstabe unverändert", () => {
    expect(encodeLetter("c", NO_MODS)).toBe("c");
  });
});

describe("transformInput (Bildschirmtastatur durch die Sticky-Modifikatoren)", () => {
  it("Ctrl + einzelner Buchstabe wird zum Control-Zeichen", () => {
    expect(transformInput("c", CTRL)).toEqual({ data: "\x03", modified: true });
    expect(transformInput("x", CTRL)).toEqual({ data: "\x18", modified: true });
  });

  it("Alt + einzelner Buchstabe bekommt den ESC-Präfix", () => {
    expect(transformInput("b", ALT)).toEqual({ data: "\x1bb", modified: true });
  });

  it("Mehrzeichen-Eingaben (Einfügen) gehen unverändert durch", () => {
    expect(transformInput("echo hallo", CTRL)).toEqual({ data: "echo hallo", modified: false });
    expect(transformInput("a\nb", ALT)).toEqual({ data: "a\nb", modified: false });
  });

  it("bereits kodiere Eingaben (hardware Ctrl+C, Pfeile) bleiben unberührt", () => {
    expect(transformInput("\x03", CTRL)).toEqual({ data: "\x03", modified: false });
    expect(transformInput("\x1b[A", ALT)).toEqual({ data: "\x1b[A", modified: false });
    expect(transformInput("\r", CTRL)).toEqual({ data: "\r", modified: false });
  });

  it("Nicht-ASCII (Umlaute, CJK) bleibt unverändert — Ctrl+ü ist kein Control-Code", () => {
    expect(transformInput("ü", CTRL)).toEqual({ data: "ü", modified: false });
  });

  it("ohne Modifikator bleibt alles unverändert", () => {
    expect(transformInput("c", NO_MODS)).toEqual({ data: "c", modified: false });
    expect(transformInput("\x7f", NO_MODS)).toEqual({ data: "\x7f", modified: false });
  });
});
