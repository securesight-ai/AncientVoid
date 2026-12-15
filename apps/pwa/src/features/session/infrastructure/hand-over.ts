import type { AttachmentRecord } from "../domain/session-dto.ts";

/**
 * A result handed to a session: the new-session form or an open session
 * picks it up once (`target` = "new" or a session id). Das Medien-Feature
 * legt ab über features/media/infrastructure/hand-over.ts — derselbe Schlüssel.
 * T112.104: Leseseite aus shared/media.ts hierher (Eigentümer Session).
 */
const PENDING = "ancientvoid.pendingAttachments";

export function takeHandOver(target: string): AttachmentRecord[] {
  try {
    const raw = sessionStorage.getItem(PENDING);
    if (!raw) return [];
    const p = JSON.parse(raw) as { target: string; attachments: AttachmentRecord[] };
    if (p.target !== target) return [];
    sessionStorage.removeItem(PENDING);
    return p.attachments;
  } catch {
    return [];
  }
}
