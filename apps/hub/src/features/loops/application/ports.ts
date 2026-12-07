import type { Adapter } from "@ancientvoid/contracts";

// Spiegel der Plattform-Formen (ADR-0146): das Feature importiert nicht nach `core`,
// die Komposition reicht Resolver und Adapter durch dieselben Formen.

/** Der Modulauflöser der Plattform (config.ts) in Hafen-Form. */
export type LoopModuleResolver = (module: string, configPath: string) => Promise<string>;

/** Ein `loops[]`-Eintrag der Konfiguration in Hafen-Form. */
export interface LoopRegistrationInput {
  id: string;
  module: string;
  enabled: boolean;
  config?: unknown;
}

/** ADR-0129/0133 (K7) als Hafen-Form: ein Adapter, dessen Lauf zwischen zwei Zügen weiterarbeitet. */
export type LoopResumableAdapter = Adapter & {
  resumesWhileIdle?(sessionId: string): Promise<boolean>;
  detach?(sessionId: string): Promise<void>;
  endsOnHandover?(sessionId: string): Promise<boolean>;
};
