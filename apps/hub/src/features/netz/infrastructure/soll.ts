import { readFileSync } from "node:fs";
import { z } from "zod";
import type { NetzSoll } from "../application/ports.ts";

const HOST_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;
/** Name einer Unit mit Endung, wie systemd ihn erlaubt: Buchstaben, Ziffern und `:-_.@\` (dazu maskierte). */
const UNIT = /^[A-Za-z0-9:_.@\\-]+\.(?:service|socket|timer|target|path|mount|slice|scope|device|swap|automount)$/;

/** Wie ein Soll-Dienst erkannt wird (ADR-0173): mindestens eine Angabe. */
const NetzSollPruefung = z
  .object({
    unit: z.string().regex(UNIT).optional(),
    userUnit: z.string().regex(UNIT).optional(),
    port: z.number().int().min(1).max(65535).optional(),
    container: z.string().min(1).max(120).optional(),
  })
  .refine((p) => Object.values(p).some((angabe) => angabe !== undefined), "ein Soll-Dienst braucht eine Angabe: Unit, Benutzer-Unit, Port oder Container");

/** Form der Soll-Liste (ADR-0154): bis T110.6 die Datei im Paket, danach die aus `datenorte.yaml` erzeugte Fassung. */
const NetzSollDatei = z.object({
  stand: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Gleiche Form wie die Host-Kennung von hostmetrics (`sshHosts[].id`, `toHostId`). */
  hosts: z.array(z.object({ id: z.string().regex(HOST_ID), label: z.string().min(1).max(60) })).max(64),
  backups: z.array(z.object({ id: z.string().min(1).max(120), host: z.string().min(1).max(63), taktSec: z.number().int().positive() })).max(256),
  dienste: z
    .array(
      z.object({
        host: z.string().regex(HOST_ID),
        name: z.string().min(1).max(120),
        beschreibung: z.string().max(300).default(""),
        pruefung: NetzSollPruefung,
      }),
    )
    .max(256)
    .default([]),
});

/** Die Soll-Liste im Paket; eine falsche Form bricht beim Lesen laut. */
export function packagedSoll(): NetzSoll {
  return NetzSollDatei.parse(JSON.parse(readFileSync(new URL("./soll.platzhalter.json", import.meta.url), "utf8")));
}
