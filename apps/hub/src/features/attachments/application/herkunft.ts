/** EPIC-P92: Herkunft eines Anhangs — fehlt bei Nutzern, die vor P92 hochgeladen haben. */
export interface AttachmentHerkunft {
  origin: "user" | "agent";
  sessionId?: string;
  path?: string;
  /** false = keine Auslese im Hintergrund (ein Ergebnis ist Ausgabe, keine Eingabe). */
  extract?: boolean;
}
