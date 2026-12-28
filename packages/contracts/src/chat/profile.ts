import { z } from "zod";

/**
 * Chat-Fassade WP1: das Profil der Chat-Oberfläche.
 *
 * Eine reine Lese-Ansicht, die der Hub beim Start aus seiner Konfiguration und dem
 * Adapterverzeichnis berechnet. Die Oberfläche legt damit nichts fest: Sie erfährt nur,
 * ob es auf diesem Hub einen Chat gibt, mit welchem Adapter, in welchem Projekt und was
 * dieser Adapter kann. Sessions, Events, Anhänge und Freigaben laufen unverändert über
 * die bestehenden Routen.
 */
export const ChatCapabilitiesSchema = z.object({
  /** Folgefrage mitten im Betrieb: der Adapter nimmt Eingaben in der Warteschlange an. */
  followUp: z.boolean(),
  /** Der laufende Zug ist abbrechbar. */
  interrupt: z.boolean(),
  /** Der Adapter kann Bilder aus Anhängen lesen. */
  images: z.boolean(),
  /** Der Adapter kann Dateien (Text, PDF) aus Anhängen lesen. */
  files: z.boolean(),
});
export type ChatCapabilities = z.infer<typeof ChatCapabilitiesSchema>;

/** Ausgeschalteter Zustand ist gültig — kein Fehler, kein 501. */
const ChatProfileDisabled = z.object({ enabled: z.literal(false) });

const ChatProfileEnabled = z.object({
  enabled: z.literal(true),
  /** Registrierte Adapter-Id aus `hub.config.json`. */
  adapter: z.string().min(1),
  /** Absoluter Arbeitsordner des Chats (liegt in `projectRoots`). */
  project: z.string().min(1),
  /** `null` = das Standardmodell dieses Adapters. */
  model: z.string().nullable(),
  /** Der Chat arbeitet immer isoliert im projekt-eigenen Worktree (ADR-0057). */
  workspaceMode: z.literal("worktree"),
  capabilities: ChatCapabilitiesSchema,
});

export const ChatProfileView = z.discriminatedUnion("enabled", [ChatProfileDisabled, ChatProfileEnabled]);
export type ChatProfileView = z.infer<typeof ChatProfileView>;
