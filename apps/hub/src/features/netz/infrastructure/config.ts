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
      /** false hieße: nur eigene und SSH-Hosts; Hosts mit eigenem Hub blieben „noch kein Abzug“. */
      mergePeers: z.boolean().default(true),
      /** Höchstes Alter des Abzugs eines Peers, bevor das nächste Lesen ihn neu holt. */
      peersIntervalSec: z.number().int().min(15).max(3600).default(60),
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
      /**
       * Restic-Repos (T110.4): je Backup ein festes Kommando, das `restic snapshots --json` liefert. Das
       * Repo-Passwort hält ein Skript oder eine Vermittler-Regel (ADR-0139), nie der Hub: `sudo -n <Skript>`.
       */
      restic: z
        .array(
          z.object({
            /** Kennung des Backups in der Soll-Liste. */
            id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
            host: z.string().regex(HOST_ID),
            /** Programm samt Argumente, ohne Shell; das erste Wort ist nie eine Option. */
            kommando: z.array(z.string().min(1)).min(1).max(16),
            intervalSec: z.number().int().min(300).max(86400).default(3600),
          }),
        )
        .max(16)
        .default([]),
      /**
       * Der Traumzyklus (T110.11–T110.13): einmal am Tag ab `stunde` Freigaben anlegen. `autofix` lässt die
       * Allowlist (Journal kürzen, alte Arbeitsordner in /tmp löschen) selbsttätig laufen — ab Werk aus,
       * weil dabei Dateien gelöscht werden. `berichtOrdner` bekommt je Lauf eine Notiz `<Datum>.md`.
       */
      /**
       * Eigene Soll-Datei (Form wie `datenorte.yaml`) statt der mitgelieferten — für Pfade und Hosts, die
       * nicht ins Repo gehören. Liegt wie die Werte des Vermittlers unter root (`/etc/ancientvoid-broker/
       * netz-soll.yaml`, für das Konto des Hubs lesbar), gepflegt mit `sudo av-zugang-edit netz`, das die
       * Fassung gegen den Vertrag prüft, bevor sie gilt. Erzeugen: `npm run netz:soll -- --ssot <Datei> --out <Ziel>`.
       */
      sollDatei: z.string().min(1).optional(),
      traum: z
        .object({
          enabled: z.boolean().default(true),
          stunde: z.number().int().min(0).max(23).default(4),
          autofix: z.boolean().default(false),
          berichtOrdner: z.string().min(1).optional(),
        })
        .prefault({}),
    })
    .prefault({}),
};
