/**
 * EPIC-P106 T106.65 — Config-Felder von `attachments` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

export const attachmentsConfig = {
  /** T7.10: local OCR — a tessdata dir with extra languages (e.g. deu),
   * set up by scripts/setup-ocr.sh without root. */
  ocr: z.object({ tessdataDir: z.string().optional() }).default({}),
};
