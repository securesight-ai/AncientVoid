/**
 * EPIC-P106 T106.17 — die Ports von `artifacts`.
 *
 * Das Feature sammelt und sichert Zug-Ergebnisse (ADR-0130). Was es dafür nicht selbst besitzt:
 * den Blick in den Arbeitsordner (Modul `code`) und die Anhangsablage (Modul `attachments`).
 * Gebunden wird beides in `apps/hub/src/composition/artifacts.ts` — dort und nur dort steht noch
 * `@ancientvoid/core` (ADR-0146, Muster `composition/commands.ts`).
 */
import type { ArtifactRef, AttachmentRecord, WorkspaceIdentity } from "@ancientvoid/contracts";

/** Datei im Arbeitsordner — genau die Felder, die artifacts liest. */
interface GefundeneDatei {
  readonly real: string;
  readonly rel: string;
  readonly size: number;
}

/** Typ- und Grundsbestimmung einer Datei (core-Modul `code` liefert mehr; artifacts braucht das). */
interface DateiMeta {
  readonly mime: string;
  readonly bytes: number;
  readonly family: ArtifactRef["family"];
}

/** Blick in den Arbeitsordner: Datei finden, Typ bestimmen, Mime aus dem Namen. */
export interface OrdnerDateien {
  resolveFile(root: string, path: string): Promise<GefundeneDatei | null>;
  fileMeta(root: string, path: string, identity: WorkspaceIdentity): Promise<DateiMeta | null>;
  mimeOf(name: string): { mime: string };
}

/** Die Ablage, in die ein Ergebnis dauerhaft geschrieben wird (core-Modul `attachments`). */
/** Woher ein Anhang kommt — die Felder, die artifacts setzt (Form von core: `AttachmentHerkunft`). */
interface AnhangHerkunft {
  origin: "user" | "agent";
  sessionId?: string;
  path?: string;
  extract?: boolean;
}

export interface AnhangAblage {
  save(bytes: Uint8Array, name: string, mimeType: string, herkunft: AnhangHerkunft): Promise<AttachmentRecord>;
}
