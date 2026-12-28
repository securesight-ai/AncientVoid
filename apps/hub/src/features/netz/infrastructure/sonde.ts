import { execFile } from "node:child_process";
import type { Abzug } from "../domain/abzug.ts";
import type { NetzAuftrag, NetzQuelle } from "../application/ports.ts";
import { liesAbzug } from "./abzug.ts";

/** Frist je Abzug: die laufende Reihe braucht unter einer Sekunde, die nächtliche auf einem NAS ein paar. */
const FRIST_MS = 30_000;
/** Die Messung liest je großer Datei einige hundert MiB — auf einer gealterten oder langsamen Platte dauert das. */
const FRIST_LESERATE_MS = 600_000;
/** Ein Abzug mit 400 Units, 400 Ports und den nächtlichen Listen bleibt weit darunter. */
const MAX_BYTES = 4 * 1024 * 1024;

// Executor-Form: lib ist ES2023, Promise.withResolvers noch nicht typisiert.
function ausfuehren(command: string, args: readonly string[], env: NodeJS.ProcessEnv = process.env, fristMs = FRIST_MS): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(command, [...args], { timeout: fristMs, maxBuffer: MAX_BYTES, killSignal: "SIGKILL", env }, (err, stdout, stderr) => {
      if (!err) return resolve(stdout);
      const detail = (stderr || stdout || err.message).trim().split("\n").at(-1) ?? err.message;
      reject(new Error(err.killed ? `${command}: keine Antwort in ${fristMs / 1000} s` : detail.slice(0, 200)));
    });
    child.stdin?.end();
  });
}

/** Der eigene Host: die Sonde aus dem Repo, die Reihe über die Umgebung — kein Kommando von außen. */
export function lokaleNetzQuelle(quelle: { id: string; label: string; skript: string; intervalSec: number }): NetzQuelle {
  return {
    id: quelle.id,
    label: quelle.label,
    art: "hub",
    intervalSec: quelle.intervalSec,
    async abrufen(auftrag: NetzAuftrag): Promise<Abzug> {
      return liesAbzug(await ausfuehren("/bin/sh", [quelle.skript], { ...process.env, NETZ_MODUS: auftrag }, auftrag === "leserate" ? FRIST_LESERATE_MS : FRIST_MS));
    },
  };
}

/**
 * Ein Host ohne Hub (ADR-0117 §7): SSH mit eigenem Schlüssel, ohne Kommando — was dort läuft, steht allein in
 * der `command=`-Zeile des Schlüssels. Liest der Schlüssel eine andere Reihe als die verlangte, sieht das der Sammler.
 */
export function sshNetzQuelle(quelle: { id: string; label: string; target: string; identityFile: string | undefined; intervalSec: number }): NetzQuelle {
  const args = [
    "-T",
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=8",
    "-o",
    "LogLevel=ERROR",
    ...(quelle.identityFile ? ["-i", quelle.identityFile, "-o", "IdentitiesOnly=yes", "-o", "IdentityAgent=none"] : []),
    "--",
    quelle.target,
  ];
  return {
    id: quelle.id,
    label: quelle.label,
    art: "ssh",
    intervalSec: quelle.intervalSec,
    // Ohne Kommando: was läuft, legt allein `command=` auf dem Zielhost fest.
    abrufen: async () => liesAbzug(await ausfuehren("ssh", args)),
  };
}
