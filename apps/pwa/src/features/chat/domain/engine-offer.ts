/**
 * ADR-0195: wann die Chat-Fläche die eigene Spracherkennung anbieten darf.
 *
 * Gezählt wird das Sprechen in der Eingabe. Der Hinweis kommt beim ersten Mal und danach jedes
 * zehnte Mal — und nur, wenn die Erkennung auf diesem Rechner fehlt, obwohl er sie könnte.
 * Ist sie schon da oder kann der Rechner sie nicht, fragt die Fläche nie (Kai, 30.12.2026).
 */
import type { SttEngineState } from "@ancientvoid/contracts";

/** Der Rhythmus des Hinweises: jedes zehnte gesprochene Stück. */
export const OFFER_EVERY = 10;

/** Nur wenn sie fehlt und der Rechner sie darf, lohnt die Frage. */
export function mayOffer(state: SttEngineState | null | undefined): boolean {
  return state === "missing";
}

/** Zählt dieser Stand überhaupt für einen Hinweis? Der Grund kommt erst aus dem Status. */
export function countsForOffer(uses: number, shownFor = 0): boolean {
  if (uses < 1 || uses === shownFor) return false;
  return uses === 1 || uses % OFFER_EVERY === 0;
}

/** Beim ersten Mal und danach jedes zehnte Mal; ein bereits gezeigter Stand wird nicht wiederholt. */
export function offerWanted(uses: number, state: SttEngineState | null | undefined, shownFor = 0): boolean {
  return countsForOffer(uses, shownFor) && mayOffer(state);
}

/** Anteil des Downloads, wie die Person ihn meint: ganze Prozente, nie über hundert. */
export function percentOf(doneBytes: number, totalBytes: number): number {
  if (!(totalBytes > 0) || !(doneBytes > 0)) return 0;
  return Math.min(100, Math.round((doneBytes / totalBytes) * 100));
}

/** Größe in Gigabyte, eine Nachkommastelle — so rechnet niemand beim Lesen. */
export function sizeInGb(bytes: number): string {
  return (bytes / 1024 ** 3).toFixed(1);
}
