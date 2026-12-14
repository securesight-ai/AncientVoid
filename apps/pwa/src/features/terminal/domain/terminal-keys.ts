/**
 * ADR-0087 Nachtrag 2026-11-28: Codierung der Terminal-Tastenleiste
 * (Termux-Muster). Reine Funktionen — die Komponente (TerminalKeys.tsx)
 * rendert, die Seite (TerminalPage.tsx) sendet.
 */

/** Tasten der Leiste; Pfeile/Home/End folgen dem Cursor-Modus des Terminals. */
export type SpecialKey =
  | "esc"
  | "tab"
  | "enter"
  | "bksp"
  | "ins"
  | "del"
  | "pgup"
  | "pgdn"
  | "home"
  | "end"
  | "up"
  | "down"
  | "left"
  | "right";

/** Einmal-Modifikatoren (sticky): gelten für den nächsten Tastendruck. */
export interface KeyModifiers {
  ctrl: boolean;
  alt: boolean;
}

export const NO_MODS: KeyModifiers = { ctrl: false, alt: false };

/** Abgelesene xterm-Modes (Terminal.modes), die die Codierung beeinflussen. */
export interface TerminalKeyModes {
  applicationCursorKeys: boolean;
}

const CSI = "\x1b[";
const SS3 = "\x1bO";

/** CSI-Modifikator-Parameter: 1 keiner, 3 Alt, 5 Ctrl, 7 Ctrl+Alt. */
function modifierParam(mods: KeyModifiers): number {
  if (mods.ctrl && mods.alt) return 7;
  if (mods.ctrl) return 5;
  if (mods.alt) return 3;
  return 1;
}

/** Tilde-Codes (ins/del/pgup/pgdn) sind modusunabhängig. */
const TILDE_KEYS: Partial<Record<SpecialKey, number>> = {
  ins: 2,
  del: 3,
  pgup: 5,
  pgdn: 6,
};

/** CSI/SS3-Schlussbyte (Pfeile, Home/End). */
const CURSOR_KEYS: Partial<Record<SpecialKey, string>> = {
  up: "A",
  down: "B",
  right: "C",
  left: "D",
  home: "H",
  end: "F",
};

/**
 * Sequenz für eine Leistentaste. Ohne Modifikator: CSI im Normalmodus,
 * SS3 bei Application-Cursor-Keys (vim, herdr & Co.). Mit Modifikator ist
 * SS3 nicht erlaubt — dann CSI 1;{mod}.
 */
export function encodeSpecialKey(key: SpecialKey, modes: TerminalKeyModes, mods: KeyModifiers): string {
  if (key === "esc") return "\x1b";
  if (key === "tab") return "\t";
  if (key === "enter") return "\r";
  // Alt+Backspace löscht in Readline ein Wort zurück.
  if (key === "bksp") return mods.alt ? "\x1b\x7f" : "\x7f";
  const tilde = TILDE_KEYS[key];
  if (tilde !== undefined) {
    return mods.ctrl || mods.alt ? `${CSI}${tilde};${modifierParam(mods)}~` : `${CSI}${tilde}~`;
  }
  const letter = CURSOR_KEYS[key];
  if (letter !== undefined) {
    if (mods.ctrl || mods.alt) return `${CSI}1;${modifierParam(mods)}${letter}`;
    return modes.applicationCursorKeys ? `${SS3}${letter}` : `${CSI}${letter}`;
  }
  throw new Error(`unbekannte Terminal-Taste: ${String(key)}`);
}

/**
 * Buchstabe mit Sticky-Modifikatoren: Ctrl auf Control-Code (\x03 für c),
 * Alt als ESC-Präfix, beides kombiniert. Nur ASCII-Buchstaben — Umlaute
 * haben keinen Control-Code.
 */
export function encodeLetter(letter: string, mods: KeyModifiers): string {
  if (!/^[a-zA-Z]$/.test(letter)) return letter;
  const core = mods.ctrl ? String.fromCharCode(letter.toUpperCase().charCodeAt(0) & 0x1f) : letter;
  return mods.alt ? `\x1b${core}` : core;
}

/**
 * Bildschirmtastatur-Eingabe (xterm onData) durch die Sticky-Modifikatoren
 * schicken: ein einzelner ASCII-Buchstabe wird kombiniert, alles andere
 * (Einfügen, Enter, hardware-seitig kodiertes Ctrl+C, Pfeile) geht
 * unverändert durch. Die aufrufende Seite entwaffnet danach in jedem Fall.
 */
export function transformInput(input: string, mods: KeyModifiers): { data: string; modified: boolean } {
  if ((mods.ctrl || mods.alt) && input.length === 1 && /^[a-zA-Z]$/.test(input)) {
    return { data: encodeLetter(input, mods), modified: true };
  }
  return { data: input, modified: false };
}
