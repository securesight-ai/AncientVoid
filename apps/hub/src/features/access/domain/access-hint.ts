import type { AccessState } from "@ancientvoid/contracts";

/**
 * EPIC-P97 T97.5: what a session is told about stored accesses — the file, the
 * names and how to use them. Null while nothing is stored.
 */
export function accessHint(state: AccessState, command: string): string | null {
  if (state.broker) return brokerHint(state, command);
  if (state.names.length === 0) return null;
  return [
    "[AncientVoid] Hinterlegte Zugänge, nutzbar ohne den Wert zu sehen:",
    `Namen: ${state.names.join(", ")}`,
    `Aufruf: ${command} secrets run NAME[,VARIABLE=NAME] --file ${shellWord(state.path)} -- <befehl>`,
    "Die Werte stehen dem Befehl als Umgebungsvariablen zur Verfügung. Lies die Datei nicht und gib keinen Wert aus.",
    `Fehlt ein Zugang, bitte den Menschen, ihn selbst in ${state.path} einzutragen — frag nie nach dem Wert.`,
  ].join("\n");
}

/** T97.10: with the broker, values never reach the session at all. */
function brokerHint(state: AccessState, command: string): string {
  const { broker } = state;
  const old = broker!.fileNames;
  return [
    "[AncientVoid] Zugänge laufen über den Vermittler; die Werte bekommst du nicht.",
    "`av-zugang list` zeigt, was eingerichtet ist. API und Datenbank: Adresse aus `av-zugang url NAME`. SSH: `av-zugang ssh NAME <befehl>` (für git: GIT_SSH_COMMAND=\"av-zugang ssh\"). sudo: nur die gelisteten Befehle, mit `sudo -n`.",
    "Antwortet der Vermittler nicht, sag es dem Menschen und umgehe ihn nicht.",
    ...(old.length
      ? [`Noch nicht umgezogen: ${old.join(", ")} — Aufruf: ${command} secrets run NAME[,VARIABLE=NAME] --file ${shellWord(broker!.filePath)} -- <befehl>`]
      : []),
    // EPIC-P124 T124.4: with an entry origin that answers, the person adds the access in the chat from a card.
    broker!.entry?.ready
      ? `Fehlt ein API-Zugang, schlage ihn vor: \`hubctl zugang vorschlagen <sessionId> --art http --name NAME --ziel https://host[:port] --pfad /anfang --grund "…"\`. Die Person legt ihn im Chat an; das Ergebnis kommt als Karte in die Session. Sonst bitte den Menschen mit \`sudo av-zugang-edit\`. Frag nie nach dem Wert und lies keine Zugangsdatei.`
      : `Fehlt ein Zugang, bitte den Menschen: Wert mit \`sudo av-zugang-edit secrets\`, Verwendung mit \`sudo av-zugang-edit rules\`. Frag nie nach dem Wert und lies keine Zugangsdatei.`,
  ].join("\n");
}

/** Quoted for a POSIX shell when needed. */
export function shellWord(word: string): string {
  return /^[A-Za-z0-9_./:=@%+-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;
}
