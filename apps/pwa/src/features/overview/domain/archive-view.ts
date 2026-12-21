/**
 * Nutzerentscheid 21.12.2026: Wird das Archiv leer, während man es ansieht — das letzte Stück
 * gelöscht oder zurückgeholt —, zeigt die Übersicht wieder die aktiven Sessions statt einer
 * leeren Liste. Ein Archiv, das schon leer geöffnet wird, bleibt der Leerzustand („nichts archiviert“),
 * und in der aktiven Ansicht passiert nichts.
 */
export function leavesEmptyArchive(showArchived: boolean, before: number, now: number): boolean {
  return showArchived && before > 0 && now === 0;
}
