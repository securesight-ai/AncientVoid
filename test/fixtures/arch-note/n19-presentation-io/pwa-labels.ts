// Beispiel N19 (T112.118): `fetch` nur als Zeichenkette, in einem RegExp und als Objektschlüssel — kein I/O.
export type SchrittArt = "lesen" | "fetch" | "anders";

export const REGELN = [[/^(webfetch|fetch)$/i, "fetch", "Ruft ab"]];

export const LABELS: Record<string, [string, string]> = {
  fetch: ["Abruf", "Abrufe"],
};
