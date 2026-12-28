/**
 * EPIC-P110 T110.3 — Config-Felder von `netz` (ADR-0173); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

const HOST_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;

export const netzConfig = {
  /**
   * Der Sammler der Abzüge (ADR-0117 §7): eigener Host plus `sshHosts` — Hosts ohne Hub, deren eigener
   * Schlüssel dort per `command=` auf die Netz-Sonde beschränkt ist. Ohne `enabled` sammelt niemand;
   * die Berichte zeigen, was der Speicher noch hält, und nennen die Quelle als fehlend.
   */
  netz: z
    .object({
      enabled: z.boolean().default(true),
      intervalSec: z.number().int().min(15).max(3600).default(60),
      sshHosts: z
        .array(
          z.object({
            id: z.string().regex(HOST_ID),
            label: z.string().min(1).max(60).optional(),
            /** `user@host` oder ein Alias; nie eine Option (kein führendes „-“). */
            target: z.string().regex(/^[A-Za-z0-9_][A-Za-z0-9_.@:-]{0,200}$/),
            /** Pfad zum privaten Schlüssel der Netz-Sonde, nie der Schlüssel selbst (ADR-0011). */
            identityFile: z.string().min(1).optional(),
            intervalSec: z.number().int().min(60).max(86400).default(300),
          }),
        )
        .max(16)
        .default([]),
    })
    .prefault({}),
};
