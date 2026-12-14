/** EPIC-P36: Zeilen-Anker für Review-Notizen. DiffPane bleibt Renderer —
 * Auswahlzustand und Notizlogik liegen in DiffReview.tsx. */
export interface LinePick {
  path: string;
  /** AC-P2-1: Commit-Abschnitt, zu dem die Zeile gehört (uncommittet → undefined). */
  commit?: string;
  side: "old" | "new";
  line: number;
  text: string;
}

export interface ReviewHooks {
  pickEnabled: boolean;
  onLinePick?: (pick: LinePick) => void;
  /** Aktuell markierter Bereich (gleicher Pfad/Commit) oder null. */
  picked: { path: string; commit?: string; side: "old" | "new"; start: number; end: number } | null;
  /** Anzahl Notizen je Datei (Badge in der Dateiliste). */
  noteCount: (path: string) => number;
}
