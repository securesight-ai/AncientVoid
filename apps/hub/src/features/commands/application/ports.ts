/**
 * EPIC-P106 T106.20 — der einzige Port, den `commands` von einem anderen Feature braucht.
 *
 * `commands` plant und PARST Befehle selbst; vom inference-Feature will es nur eine Sache:
 * eine Modell-Anfrage darf nur durch die Modell-Pforte laufen (BUG-0272). Gebunden wird der
 * Port in `apps/hub/src/composition/commands.ts` — dort und nur dort steht `@ancientvoid/core`,
 * solange inference dort noch liegt (ADR-0146, Muster `composition/vcs.ts`).
 */

/**
 * Hintergrund-Anfrage durch die Modell-Pforte — genau der Aufruf, den `model.ts` für den
 \* Planer und die Text-Umformung tut. Die Pforte selbst sieht `commands` nie: sie gehört der Composition und
 * wird dort festgehalten (`composition/commands.ts`). Ein Modell kann also nicht an der Pforte
 * vorbei laufen, indem jemand eine eigene Konfiguration baut (BUG-0272).
 */
export interface ModellTor {
  hintergrundAnfrage<T>(
    modell: string | undefined,
    url: string,
    inhaber: string,
    warum: string,
    ausführen: () => Promise<T>,
  ): Promise<T>;
}
