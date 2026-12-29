/**
 * EPIC-P106 T106.65 — Config-Felder von `hostmetrics` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

export const hostmetricsConfig = {
  /** EPIC-P59 (ADR-0078): Metrik-Seite — Sampler im Hub, Poll nur konfiguierter
   * Quellen; ohne Abschnitt kein Sampler, aber ein leerer Report. */
  /**
   * EPIC-P81 (ADR-0117): Host-Monitoring. Ohne Abschnitt misst der Hub seinen
   * eigenen Host; `sshHosts` sind Hosts ohne Hub (z. B. ein NAS), deren Schlüssel
   * dort per `command=` auf das feste Lese-Kommando beschränkt ist.
   */
  hostMetrics: z
    .object({
      enabled: z.boolean().default(true),
      intervalSec: z.number().int().min(2).max(300).default(5),
      mergePeers: z.boolean().default(true),
      sshHosts: z
        .array(
          z.object({
            id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
            label: z.string().min(1).max(60).optional(),
            /** `user@host` oder ein Alias; nie eine Option (kein führendes „-“). */
            target: z.string().regex(/^[A-Za-z0-9_][A-Za-z0-9_.@:-]{0,200}$/),
            /** Pfad zum privaten Schlüssel, nie der Schlüssel selbst (ADR-0011). */
            identityFile: z.string().min(1).optional(),
            intervalSec: z.number().int().min(15).max(3600).default(60),
          }),
        )
        .max(16)
        .default([]),
      /**
       * ADR-0186: fremde Messprogramme, die `ancientvoid.messwerte/1` ausgeben. Ihre Werte zählen in keiner
       * Summe. `command` ist die Argumentliste, ohne Shell. Ohne `host` stehen sie beim eigenen Host; mit
       * `host` (Ergänzung 29.12.2026, bmax hinter ssh) wird der Eintrag ein eigener Host der Art `external`,
       * damit die Werte nicht als Werte dieses Rechners erscheinen.
       */
      externalSources: z
        .array(
          z.object({
            id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,30}$/),
            command: z.array(z.string().min(1)).min(1).max(20),
            intervalSec: z.number().int().min(15).max(3600).default(60),
            host: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/).optional(),
          }),
        )
        .max(8)
        .default([]),
    })
    .prefault({})
    .superRefine((hm, ctx) => {
      // Zwei Quellen mit derselben Host-ID würden im Verlauf ineinander laufen; eine sshHost-ID ebenso.
      const hosts = hm.externalSources.flatMap((s) => (s.host ? [s.host] : []));
      for (const [i, host] of hosts.entries()) {
        if (hosts.indexOf(host) !== i) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["externalSources"], message: `host "${host}" doppelt` });
        else if (hm.sshHosts.some((h) => h.id === host)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["externalSources"], message: `host "${host}" ist schon eine sshHost-ID` });
      }
    }),
};
