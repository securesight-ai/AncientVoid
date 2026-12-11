/**
 * EPIC-P106 T106.65 — Config-Felder von `identity` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";
import { istOrigin } from "../../../platform/config-access-paths.ts";

export const identityConfig = {
  /** T2.5/ADR-0150: WebAuthn relying-party for destructive approvals — the hub's first access path
   * (further ones: `server.accessPaths`). Defaults suit local dev only; in a network point `rpId`/`origin`
   * at the real HTTPS address, or every real ceremony fails its origin check (that check is the point). */
  webauthn: z
    .object({
      rpId: z.string().default("localhost"),
      rpName: z.string().default("AncientVoid"),
      origin: z.string().refine(istOrigin, "origin muss ein Origin sein: Schema, Host, optional Port — ohne Pfad, Abfrage oder Anmeldedaten").default("http://localhost:7373"),
    })
    .prefault({}),
};
