import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { attachmentKind, type AttachmentRecord } from "@ancientvoid/contracts";

/**
 * EPIC-P106 T106.58 (Weg B1, D1): die Anhangsablage ist ein Hub-Feature, `media` beschreibt den
 * Griff in sie nur über seinen eigenen Hafen (`AttachmentGriff` in den Contracts). Ein media-Test
 * prüft gegen dieses Doppel — die echte Ablage (Datenbank, Dateien, Extraktion) prüft
 * `apps/hub/test/features/attachments/`.
 */
export type Ablage = {
  save(bytes: Uint8Array, name: string, mimeType: string): Promise<AttachmentRecord>;
  get(id: string): AttachmentRecord | undefined;
  pathOf(id: string): string;
  text(id: string): Promise<string | null>;
};

export function ablageDoppel(root: string): Ablage {
  const ordner = join(root, "attachments");
  const records = new Map<string, AttachmentRecord>();
  return {
    async save(bytes: Uint8Array, name: string, mimeType: string): Promise<AttachmentRecord> {
      const id = createHash("sha256").update(bytes).digest("hex");
      await mkdir(ordner, { recursive: true });
      await writeFile(join(ordner, id), bytes);
      const record: AttachmentRecord = {
        id, name, mimeType,
        bytes: bytes.byteLength,
        kind: attachmentKind(mimeType, name),
        createdAt: new Date().toISOString(),
        extraction: { status: "none", method: null, chars: 0, error: null },
      };
      records.set(id, record);
      return record;
    },
    get(id: string) { return records.get(id); },
    pathOf(id: string) { return join(ordner, id); },
    async text(id: string) {
      const record = records.get(id);
      if (!record || record.kind !== "text") return null;
      return readFile(join(ordner, id), "utf8");
    },
  };
}
