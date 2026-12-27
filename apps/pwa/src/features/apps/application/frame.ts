import type { ComponentChildren } from "preact";
import type { EntryVerdict } from "../domain/target.ts";
import type { AppEntry, AppWindowResult } from "../domain/types.ts";
import type { AppsLauncherPort, AppsStoragePort, VaultRoot } from "./ports.ts";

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
  /** Öffnet einen geprüften Link (HTTPS, oder HTTP zu diesem Rechner) in einem neuen Tab, ohne opener und Referrer. */
  openExternal: (url: string) => boolean;
  /** EPIC-P115 T115.4: öffnet die App im eigenen Fenster; ein offenes Fenster kommt nach vorn (`focused`). */
  openAppWindow: (appId: string) => Promise<AppWindowResult>;
  /** Bittet das eigene Fenster der App zurückzugeben; false, wenn keines offen ist. */
  recallAppWindow: (appId: string) => boolean;
  appWindowOpen: (appId: string) => boolean;
  /** Ruft `listener`, wenn sich die offenen Fenster ändern. */
  subscribeAppWindows: (listener: () => void) => () => void;
  /** Diese Instanz läuft selbst im eigenen Fenster: von hier öffnet kein Knopf ein zweites. */
  inAppWindow: boolean;
  /** Meldet eine eingebundene Seite der App; die Rückgabe meldet sie ab. */
  claimEditor: (appId: string) => () => void;
  /** Hat der Eintrag gerade einen offenen Editor — eine eingebundene Seite, eine Karte oder das eigene Fenster? */
  isRunning: (id: string) => boolean;
  /** EPIC-P115 T115.5: die Notizen-Ordner des Hubs, für die Zuordnung eines Obsidian-Eintrags. */
  vaultRoots: () => Promise<VaultRoot[]>;
  /** EPIC-P125: der Starter am Rechner des Hubs — Liste für die Übernahme, Start für den Tipp. */
  launcher: AppsLauncherPort;
  /** EPIC-P125 T125.5: das Symbol eines Starter-Eintrags als Objekt-URL; einmal je Instanz geholt, null ohne Symbol. */
  iconUrl: (desktopId: string) => Promise<string | null>;
};
