import type { ComponentChildren } from "preact";
import type { EntryVerdict } from "../domain/target.ts";
import type { AppEntry } from "../domain/types.ts";
import type { AppsStoragePort } from "./ports.ts";

/** EPIC-P115 — Frame des Features apps: injizierte Ports. Die Instanz entsteht in `createAppsFeature`. */
export type AppsFrame = {
  storage: AppsStoragePort;
  /** Wählbare Symbole mit Beschriftung; die Reihenfolge ist die der Auswahl. */
  icons: readonly { id: string; label: string }[];
  /** Bauzeit-Freigabe `VITE_AV_EMBED_ORIGINS`; leer heißt nur extern möglich. */
  embedOrigins: readonly string[];
  embedOriginProblems: readonly string[];
  hubOrigin: string;
  /** Öffnungsart und Problem eines Eintrags — dieselbe reine Funktion vor Speichern, Vorschau und Öffnen. */
  judge: (entry: AppEntry) => EntryVerdict;
  /** Symbol aus app/ (Features importieren nicht aus app/). */
  RenderIcon: (props: { id: string }) => ComponentChildren;
  /** Öffnet einen HTTPS-Link in einem neuen Tab, ohne opener und Referrer. */
  openExternal: (url: string) => boolean;
  /** Hat der Eintrag gerade einen offenen Editor (Seite oder Fenster)? */
  isRunning: (id: string) => boolean;
};
