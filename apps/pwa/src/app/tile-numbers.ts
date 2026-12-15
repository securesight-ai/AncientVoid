import { visibleTiles, type Workspace } from "./workspace/tiles.ts";

/** EPIC-P86 T86.7 (Nutzerwunsch 26.11.2026): Kachel-Nummern für die
 * Übersichtskarten — dieselbe Nummer wie .tile-no am Fensterrand, damit
 * Sessions ihren Fenstern zuzuordnen sind. Schlüssel wie tileRefOf
 * (remoteHost), erste Kachel gewinnt. */
export function tileNumbers(ws: Workspace): Map<string, number> {
  const tileNos = new Map<string, number>();
  visibleTiles(ws).forEach((ref, i) => {
    if (ref) {
      const key = `${ref.hostId ?? ""}:${ref.sessionId}`;
      if (!tileNos.has(key)) tileNos.set(key, i + 1);
    }
  });
  return tileNos;
}
