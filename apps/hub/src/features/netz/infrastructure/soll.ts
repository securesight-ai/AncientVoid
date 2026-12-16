import { readFileSync } from "node:fs";
import { z } from "zod";
import type { NetzSoll } from "../application/ports.ts";

/** Form der Soll-Liste (ADR-0154): bis T110.6 die Datei im Paket, danach die aus `datenorte.yaml` erzeugte Fassung. */
const NetzSollDatei = z.object({
  stand: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Gleiche Form wie die Host-Kennung von hostmetrics (`sshHosts[].id`, `toHostId`). */
  hosts: z.array(z.object({ id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/), label: z.string().min(1).max(60) })).max(64),
  backups: z.array(z.object({ id: z.string().min(1).max(120), host: z.string().min(1).max(63), taktSec: z.number().int().positive() })).max(256),
});

/** Soll-Liste aus Text; eine falsche Form bricht beim Lesen laut. */
function parseSoll(text: string): NetzSoll {
  return NetzSollDatei.parse(JSON.parse(text));
}

/** Die Soll-Liste im Paket (Platzhalter bis T110.6). */
export function packagedSoll(): NetzSoll {
  return parseSoll(readFileSync(new URL("./soll.platzhalter.json", import.meta.url), "utf8"));
}
