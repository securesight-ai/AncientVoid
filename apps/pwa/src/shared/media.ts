import type { AttachmentRecord } from "./api.ts";

/** 83_000 → "1:23", 3_723_000 → "1:02:03". */
export function formatTimestamp(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/**
 * A result handed to a session: the new-session form or an open session
 * picks it up once (`target` = "new" or a session id). Das Medien-Feature
 * legt ab über features/media/infrastructure/hand-over.ts — derselbe Schlüssel.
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
