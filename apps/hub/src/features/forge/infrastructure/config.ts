/**
 * EPIC-P106 T106.65 — Config-Felder von `forge` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

export const forgeConfig = {
  /** EPIC-P37 (ADR-0056): GitLab im Session-Kontext. Default: lokales glab
   * des Betriebsnutzers; E2E setzt `command` auf einen Stub. */
  forge: z
   .object({
     gitlab: z
       .object({
         command: z.string().min(1).default("glab"),
         /** Default-Host, wenn ein Remote nicht eindeutig ist (selten). */
         host: z.string().min(3).max(253).optional(),
         /** Token als Dateireferenz (erste Zeile) — nie in der Config selbst. */
         tokenFile: z.string().min(1).optional(),
       })
       .default({ command: "glab" }),
      /** EPIC-P73 (ADR-0094): GitHub als zweiter Forge neben GitLab — beide
       * parallel möglich. Der Token speist die Issue-Session-Bridge und die
       * GitHub-Actions-Anzeige; ein volles ForgePanel für GitHub-Remotes ist
       * bewusst nicht Teil davon (Out, siehe ADR-0094 Abgewogen). */
      github: z
        .object({
          /** GitHub-Token (Issues lesen/schreiben, Actions lesen) als
           * Dateireferenz (erste Zeile) — nie in der Config selbst. */
          tokenFile: z.string().min(1).optional(),
        })
        .default({}),
   })
   .default({ gitlab: { command: "glab" }, github: {} }),
};
