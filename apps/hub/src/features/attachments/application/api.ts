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
  /** Zeilen der Session entfernen; eine Datei fällt erst, wenn keine Zeile ihre id mehr teilt (BUG-0383). */
  deleteSession(sessionId: string): Promise<void>;
  /** Reste ohne Session räumen (Hub-Start, BUG-0383) — gleiche Datei-Regel wie deleteSession. */
  purgeOrphans(): Promise<{ rows: number }>;
  settled(id: string, timeoutMs?: number): Promise<AttachmentRecord | undefined>;
  text(id: string): Promise<string | null>;
  reextract(id: string): Promise<AttachmentRecord | undefined>;
  resolve(ids: readonly string[]): Promise<PromptAttachment[]>;
  /**
   * Ein hochgeladener Anhang bekommt seine Sitzung (BUG-0383, Folge).
   *
   * Ohne Bindung trägt er keine Sitzung und fällt deshalb bei `deleteSession` nicht weg —
   * er liegt für immer. Bereits gebundene bleiben, wie sie sind: eine Datei, die schon zu
   * einer Sitzung gehört, wird nicht umgehängt.
   */
  bind(ids: readonly string[], sessionId: string): Promise<number>;
}
