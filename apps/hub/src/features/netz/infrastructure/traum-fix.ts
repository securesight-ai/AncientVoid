/**
 * EPIC-P110 T110.11/T110.13: die Ausführung der Fixes — feste Programme mit Argumentliste, ohne Shell-Zeile,
 * mit niedriger Priorität und Frist —, und die Notiz des Laufs.
 */
import { execFile } from "node:child_process";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { TraumAusfuehrer } from "../application/traum-lauf.ts";
import type { TraumFix } from "../domain/traum-fix.ts";

const MINUTE = 60_000;

function kommando(fix: TraumFix, skripte: string): { argv: string[]; fristMs: number } {
  switch (fix.art) {
    case "datei-neu-schreiben":
      return { argv: ["/bin/sh", join(skripte, "ssd-refresh.sh"), fix.pfad], fristMs: 120 * MINUTE };
    case "unit-neustart":
      return { argv: ["systemctl", "--user", "restart", "--", fix.unit], fristMs: 2 * MINUTE };
    case "datei-loeschen":
      return { argv: ["/bin/sh", join(skripte, "alt-datei-loeschen.sh"), fix.pfad, String(fix.bytes), String(fix.mtimeSec)], fristMs: MINUTE };
    case "journal-kuerzen":
      return { argv: ["journalctl", "--vacuum-size=1G"], fristMs: 5 * MINUTE };
    case "tmp-aufraeumen":
      return { argv: ["/bin/sh", join(skripte, "tmp-aufraeumen.sh"), fix.pfad], fristMs: 10 * MINUTE };
  }
}

export function createTraumAusfuehrer(skripte: string): TraumAusfuehrer {
  return {
    ausfuehren(fix) {
      const { argv, fristMs } = kommando(fix, skripte);
      // nice 19, I/O-Klasse „idle“: ein Fix verdrängt nichts (EPIC-P110 §3.4).
      return new Promise((resolve) => {
        const kind = execFile("nice", ["-n", "19", "ionice", "-c3", ...argv], { timeout: fristMs, maxBuffer: 1024 * 1024, killSignal: "SIGTERM" }, (err, stdout, stderr) => {
          const text = `${stdout}${stderr}`.trim();
          resolve({ ok: !err, ausgabe: err?.killed ? `${text}\nabgebrochen nach ${fristMs / MINUTE} min` : text || (err?.message ?? "") });
        });
        kind.stdin?.end();
      });
    },
  };
}

/** Schreibt `<ordner>/<datum>.md` in einem Schritt. Ein Commit ist Sache dessen, dem der Ordner gehört. */
export function createTraumNotiz(ordner: string): (datum: string, text: string) => Promise<void> {
  return async (datum, text) => {
    await mkdir(ordner, { recursive: true });
    const ziel = join(ordner, `${datum}.md`);
    await writeFile(`${ziel}.tmp`, text, "utf8");
    await rename(`${ziel}.tmp`, ziel);
  };
}
