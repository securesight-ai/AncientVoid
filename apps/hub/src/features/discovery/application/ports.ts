/**
 * EPIC-P112 T112.39: Hafen für Spiegel-Lesen (fs/sqlite) —
 * application kennt nur diesen Griff; infrastructure bindet node:*.
 */

/** Eine Zeile der Sitzung im opencode-Bestand (fremde, nur lesbare Datenbank). */
export interface OpenCodeSessionRow {
  title?: string | null;
  directory?: string | null;
  time_created?: number | null;
  time_updated?: number | null;
}

/** Ein Teil einer Nachricht: `data` und `mdata` sind rohes JSON. */
export interface OpenCodePartRow {
  time_created: number | null;
  data: string;
  mdata: string | null;
}

export interface DiscoveryIo {
  pathExists(path: string): boolean;
  /**
   * Liest Sitzung und neue Teile (nach `sinceMs`) aus der opencode-Datenbank. `null`, wenn die
   * Datei fehlt, nicht read-only zu öffnen ist, die Sitzung nicht kennt oder die Abfrage scheitert.
   */
  readOpenCode(dbPath: string, nativeId: string, sinceMs: number): { session: OpenCodeSessionRow; rows: OpenCodePartRow[] } | null;
}
