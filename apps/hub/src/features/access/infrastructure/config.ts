/**
 * EPIC-P106 T106.65 — Config-Felder von `access` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

export const accessConfig = {
  /** EPIC-P97 (ADR-0137): file for secrets a person enters by hand. Default:
   * `$XDG_CONFIG_HOME/ancientvoid/secrets.env` (usually under `~/.config`). */
  secretsFile: z.string().min(1).optional(),
  /** EPIC-P97 T97.10 (ADR-0139): where an installed access broker is found.
   * Without that folder and socket the hub works with `secretsFile` alone. */
  broker: z
    .object({
      configDir: z.string().min(1).default("/etc/ancientvoid-broker"),
      socket: z.string().min(1).default("/run/ancientvoid-broker/control.sock"),
    })
    .prefault({}),
  /** EPIC-P97 T97.4: watch for new accesses on this machine (env files, SSH
   * hosts and keys, tool logins) in the home directory, the project roots and
   * `roots`. Names, paths and modes only. */
  accessWatch: z
    .object({
      enabled: z.boolean().default(true),
      /** Default: the home directory of the hub's account. */
      home: z.string().min(1).optional(),
      roots: z.array(z.string().min(1)).default([]),
      intervalMinutes: z.number().int().min(1).max(1440).default(15),
    })
    .prefault({}),
};
