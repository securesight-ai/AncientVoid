/**
 * Chat-Fassade WP4 — Anhänge einer Frage.
 *
 * Die Fläche rechnet hier nur nach: was darf überhaupt hochgeladen werden, und wie zeigt man
 * es in Alltagssprache. Der Upload selbst läuft über den Port der App (bestehende
 * Hub-Route `POST /api/attachments`), die Ids gehen mit der Frage an den Hub.
 */
export interface ChatAttachmentPick {
  name: string;
  mimeType: string;
  bytes: number;
}

export type ChatAttachmentReject = "empty_file" | "too_big";

/** Eine Obergrenze, damit niemand versehentlich ein ganzes Laufwerk hochlädt. */
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

export function rejectPick(pick: ChatAttachmentPick): ChatAttachmentReject | null {
  if (pick.bytes <= 0) return "empty_file";
  if (pick.bytes > MAX_ATTACHMENT_BYTES) return "too_big";
  return null;
}

/** „1,2 MB“ / „840 KB“ — für die Chips in der Eingabekarte. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1).replace(".", ",")} MB`;
}

/** Ein Chip-Text, der auch lange Namen lesbar lässt. */
export function attachmentLabel(pick: ChatAttachmentPick): string {
  const name = pick.name.length > 40 ? `${pick.name.slice(0, 37)}…` : pick.name;
  const size = formatBytes(pick.bytes);
  return size === "" ? name : `${name} · ${size}`;
}

/** Dateien werden nach Id zusammengeführt (derselbe Inhalt zweimal gewählt = ein Anhang). */
export function dedupeAttachments<T extends { id: string }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}
