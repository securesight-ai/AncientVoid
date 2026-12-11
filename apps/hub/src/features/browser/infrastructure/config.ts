/**
 * EPIC-P106 T106.65 — Config-Felder von `browser` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

export const browserConfig = {
  /** EPIC-P39 (ADR-0059): zusätzliche Test-Origins für den Browser-Arbeitsplatz (z. B. "http://127.0.0.1:5173");
   * Standardziele sind nur die registrierten Workspace-Services der Session. */
  browserOrigins: z.array(z.string().url()).max(20).default([]),
  /** EPIC-P39: false = sichtbares Chromium-Fenster auf dem Host (braucht eine Anzeige); die PWA zeigt weiter das Bild. */
  browserHeadless: z.boolean().default(true),
};
