import type { AccessState } from "@ancientvoid/contracts";

/**
 * EPIC-P97 T97.5: what a session is told about stored accesses — the file, the
 * names and how to use them. Null while nothing is stored.
 */
export function accessHint(state: AccessState, command: string): string | null {
  if (state.names.length === 0) return null;
  return [
    "[AncientVoid] Hinterlegte Zugänge, nutzbar ohne den Wert zu sehen:",
    `Namen: ${state.names.join(", ")}`,
    `Aufruf: ${command} secrets run NAME[,VARIABLE=NAME] --file ${shellWord(state.path)} -- <befehl>`,
    "Die Werte stehen dem Befehl als Umgebungsvariablen zur Verfügung. Lies die Datei nicht und gib keinen Wert aus.",
    `Fehlt ein Zugang, bitte den Menschen, ihn selbst in ${state.path} einzutragen — frag nie nach dem Wert.`,
  ].join("\n");
}

/** Quoted for a POSIX shell when needed. */
export function shellWord(word: string): string {
  return /^[A-Za-z0-9_./:=@%+-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;
}
