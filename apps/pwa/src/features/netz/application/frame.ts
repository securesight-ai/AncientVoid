/** Frame des Moduls netz: injizierte Ports. Die Instanz entsteht in `createNetzFeature` und erreicht die
 * Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { NetzApi, NetzStore } from "./ports.ts";
import type { NetzTab } from "../domain/netz-tabs.ts";

export type NetzFrame = {
  api: NetzApi;
  store: NetzStore;
  /** Adressen der Seite und ihrer Reiter (gehören dem Router der App). */
  hashes: { netz: string; tab: (tab: NetzTab) => string; vaultDatei: (pfad: string) => string };
  /** Die Uhr für „seit wann“ und „vor …“ — in Tests gestellt. */
  jetzt: () => number;
  /** „Fehler analysieren“: öffnet „Neue Session“ mit diesem Auftrag (gehört der App, nicht dem Netz). */
  analysiere: (auftrag: string) => void;
};
