// EPIC-P85 §3.4: Visualizer als Daten, nicht als Code im Chat-Renderer.
// Eine neue Adapter-Familie mit feingranularen Werkzeug-Ereignissen ist ein
// Eintrag hier plus ein Fixture-Test — nie ein Sonderfall im Renderer. Familien
// ohne feingranulare Ereignisse (aider, hermes, jsonrpc) stehen in der
// EPIC-Tabelle §3.3 als Grenze im Epic und haben hier nichts zu erfinden.
// Der Namen-Resolver ist geteilt (turns.ts): die Registry entscheidet über
// denselben Namen, den die Züge zeigen.
import type { NormalizedEvent } from "../../../shared/ws.ts";
import { inputOf, toolName } from "../turns.ts";

export interface VisualizerEntry {
  /** Registry-Name — für Tests und spätere Visualizer-Typen. */
  id: string;
  /** Werkzeugnamen, auf die dieser Eintrag greift (Resolver-Form, kleingeschrieben; auch der lokale Teil bei `container.exec`). */
  names: readonly string[];
  /** Kategorie-Signal aus dem Ereignis selbst (ACP `kind`) — entscheidet, wenn der Name es nicht tut. */
  kindSignal?: string;
  /** Eingabe-Schlüssel, die den Pfad tragen — nur für Familien, die den Pfad im Aufruf selbst nennen. Leer bei Ausgabe-Familien. */
  inputPathKeys: readonly string[];
  /** Sucht den Ausgabe-Text nach Bildnamen (Schalen-Familie). */
  scanOutput: boolean;
  enabled: boolean;
}

export const VISUALIZER_ENTRIES: readonly VisualizerEntry[] = [
  {
    // Die Read-Familie: der Werkzeugaufruf nennt den Pfad selbst. Namen = Read-Zeile
    // der gemeinsamen KIND_RULES (turns.ts), Eingabe-Schlüssel = die bei der
    // Nutzerfund-Arbeit (23.11.2026) belegten.
    id: "read-family",
    names: ["read", "view", "cat", "open", "read_file", "readfile", "notebookread", "view_image"],
    kindSignal: "read",
    inputPathKeys: ["path", "file_path", "file", "filePath"],
    scanOutput: false,
    enabled: true,
  },
  {
    // Die Schalen-Familie: Bilder stehen nur als Namen in der Ausgabe.
    id: "shell-family",
    names: ["bash", "shell", "exec", "exec_command", "local_shell_call", "container.exec"],
    inputPathKeys: [],
    scanOutput: true,
    enabled: true,
  },
];

/** Der Registry-Eintrag zu einem Werkzeugaufruf — über den geteilten Resolver
 * (name/tool/command, lokaler Segment) oder über das Kategorie-Signal.
 * Deaktivierte Einträge werden übersprungen. */
export function visualizerFuer(use: NormalizedEvent, eintraege: readonly VisualizerEntry[] = VISUALIZER_ENTRIES): VisualizerEntry | undefined {
  const name = toolName(use).toLowerCase();
  const lokal = name.split(/\.|__|\//).at(-1) ?? name;
  const kategorie = typeof (use.payload as { kind?: unknown }).kind === "string" ? String((use.payload as { kind: unknown }).kind) : "";
  return eintraege.find(
    (e) => e.enabled && (e.names.includes(name) || e.names.includes(lokal) || (e.kindSignal !== undefined && e.kindSignal === kategorie)),
  );
}

/** Pfad aus der (ggf. JSON-Zeichenketten-)Eingabe — Schlüssel pro Eintrag. */
export function pfadAusEintrag(use: NormalizedEvent, eintrag: VisualizerEntry): string {
  const input = inputOf(use);
  for (const schlüssel of eintrag.inputPathKeys) {
    if (typeof input[schlüssel] === "string" && input[schlüssel] !== "") return String(input[schlüssel]);
  }
  return "";
}
