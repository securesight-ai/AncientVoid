/**
 * EPIC-P110 T110.4: Restic lesen, ohne das Repo-Passwort im Hub zu haben (EPIC-P110 §3.7, ADR-0139). Je Quelle
 * steht ein festes Kommando in der Hub-Config — meist `sudo -n <festes Skript>` über eine Vermittler-Regel —,
 * das `restic snapshots --json` liefert; das Skript hält das Passwort selbst. Der Hub führt es ohne Shell aus
 * und liest daraus den jüngsten Snapshot.
 */
import { execFile } from "node:child_process";
import { z } from "zod";
import type { NetzResticPort, NetzResticQuelle } from "../application/ports.ts";

/** Ein Abruf darf dauern: ein kaltes Repo oder ein Netzpfad brauchen ihre Zeit, dann gilt die Frist. */
const FRIST_MS = 60_000;
const MAX_BYTES = 4 * 1024 * 1024;

/** Die Felder eines Snapshots, die zählen; `restic snapshots --json` nennt noch Baum, Pfade und Kennungen. */
const Snapshots = z.array(z.object({ time: z.string().min(1) }));

/** Die Zeit des jüngsten Snapshots; null ohne Snapshot. Wirft mit lesbarem Grund, wenn es kein Restic war. */
export function juengsterSnapshot(text: string): number | null {
  let roh: unknown;
  try {
    roh = JSON.parse(text);
  } catch {
    throw new Error("keine Snapshot-Liste");
  }
  const zeiten = Snapshots.safeParse(roh);
  if (!zeiten.success) throw new Error("keine Snapshot-Liste");
  const ms = zeiten.data.map((s) => Date.parse(s.time)).filter((n) => !Number.isNaN(n));
  return ms.length === 0 ? null : Math.max(...ms);
}

// Executor-Form: lib ist ES2023, Promise.withResolvers noch nicht typisiert.
function ausfuehren(kommando: readonly string[]): Promise<string> {
  const [programm, ...args] = kommando;
  return new Promise((resolve, reject) => {
    const child = execFile(programm ?? "", args, { timeout: FRIST_MS, maxBuffer: MAX_BYTES, killSignal: "SIGKILL" }, (err, stdout, stderr) => {
      if (!err) return resolve(stdout);
      const detail = (stderr || stdout || err.message).trim().split("\n").at(-1) ?? err.message;
      reject(new Error(err.killed ? `${programm}: keine Antwort in ${FRIST_MS / 1000} s` : detail.slice(0, 200)));
    });
    child.stdin?.end();
  });
}

const fehlerText = (error: unknown): string => (error instanceof Error ? error.message : String(error)).slice(0, 200);

/**
 * Ohne Quellen gibt es keinen Port: nichts zu lesen, nichts als fehlende Quelle. Mit welchen liest er im Takt und
 * beim Start; das Ergebnis steht im Speicher des Prozesses — der nächste Abruf liest es wieder, ein Neustart
 * verliert es für Sekunden.
 */
export function createResticPort(quellen: readonly NetzResticQuelle[], logger: { warn(message: string, fields?: Record<string, unknown>): void }): NetzResticPort | null {
  if (quellen.length === 0) return null;
  const stand = new Map(quellen.map((quelle) => [quelle.id, { quelle, lastOk: null as number | null, fehler: null as string | null, gelesen: false, laeuft: false }]));
  const timers: ReturnType<typeof setInterval>[] = [];
  let gestoppt = false;

  async function abrufen(id: string): Promise<void> {
    const ein = stand.get(id);
    if (!ein || ein.laeuft) return;
    ein.laeuft = true;
    try {
      const lastOk = juengsterSnapshot(await ausfuehren(ein.quelle.kommando));
      if (gestoppt) return;
      ein.lastOk = lastOk;
      ein.fehler = null;
      ein.gelesen = true;
    } catch (error) {
      const fehler = fehlerText(error);
      if (ein.fehler === null) logger.warn("netz restic source failed", { id, error: fehler });
      ein.fehler = fehler;
    } finally {
      ein.laeuft = false;
    }
  }

  return {
    async start() {
      const erste = [...stand.keys()].map((id) => abrufen(id));
      for (const id of stand.keys()) {
        const timer = setInterval(() => void abrufen(id), (stand.get(id)?.quelle.intervalSec ?? 3600) * 1000);
        timer.unref?.();
        timers.push(timer);
      }
      await Promise.all(erste);
    },
    stop() {
      gestoppt = true;
      for (const timer of timers) clearInterval(timer);
    },
    abrufen,
    // Was nie gelesen wurde oder beim letzten Mal scheiterte, macht den Bericht unvollständig; ein leeres Repo nicht.
    get fehlendeQuellen(): readonly string[] {
      return [...stand.values()].some((ein) => ein.fehler !== null || !ein.gelesen) ? ["restic"] : [];
    },
    lastOk(host, backup) {
      const ein = stand.get(backup);
      return ein?.quelle.host === host ? ein.lastOk : null;
    },
  };
}
