import type { Adapter } from "@ancientvoid/contracts";

// Spiegel der Plattform-Formen (ADR-0146): das Feature importiert nicht nach `core`,
// die Komposition reicht Resolver und Adapter durch dieselben Formen.

/**
 * Lädt ein Loop-Modul (Spec → Instantiierung). Der dynamische `import()` liegt in
 * composition/ (import-nur-literal gilt nur in features/).
 */
export type LoopModuleResolver = (module: string, configPath: string) => Promise<unknown>;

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
