import type { AttachmentRecord } from "@ancientvoid/contracts";

/**
 * Ein Ergebnis, das einer Session übergeben wird: Das Neue-Session-Formular oder eine
 * offene Session nimmt es einmal auf (`target` = "new" oder eine Session-ID). Dieselbe
 * Ablage wie `takeHandOver` in `features/session/infrastructure/hand-over.ts` — der Schlüssel ist der Vertrag
 * zwischen beiden Seiten; der E2E-Test media.spec.ts prüft den Weg.
 */
const PENDING = "ancientvoid.pendingAttachments";

export function handOver(target: string, attachment: AttachmentRecord): void {
  sessionStorage.setItem(PENDING, JSON.stringify({ target, attachments: [attachment] }));
}
