/**
 * EPIC-P106 T106.58: öffentliche Fläche der Anhangsablage (D2). Der Hub legt Bytes ab (Upload,
 * Screenshot, Agent-Ergebnis), erkennt die Art und gewinnt Text daraus. Nur diese Typen verlassen
 * das Feature — `infrastructure/attachment.store.ts` und `infrastructure/extract.ts` sind innen.
 */
import type { AttachmentRecord, PromptAttachment } from "@ancientvoid/contracts";
import type { AttachmentHerkunft } from "./herkunft.ts";


/** Die Ablage selbst: speichern, wiederfinden, Text holen. */
export interface AttachmentApi {
  pathOf(id: string): string;
  save(bytes: Uint8Array, name: string, mimeType: string, herkunft?: AttachmentHerkunft): Promise<AttachmentRecord>;
  get(id: string): AttachmentRecord | undefined;
  bySource(sessionId: string, path: string): AttachmentRecord | undefined;
  settled(id: string, timeoutMs?: number): Promise<AttachmentRecord | undefined>;
  text(id: string): Promise<string | null>;
  reextract(id: string): Promise<AttachmentRecord | undefined>;
  resolve(ids: readonly string[]): Promise<PromptAttachment[]>;
}
