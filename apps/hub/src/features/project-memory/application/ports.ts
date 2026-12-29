import type { LearningPlaces } from "@ancientvoid/contracts";

/** Dateizugriff für den Leser. Pfade sind absolut. */
export interface MemoryFiles {
  /** Dateinamen eines Ordners; ein fehlender Ordner ist leer. */
  list(dir: string): Promise<string[]>;
  /** Höchstens `max` Zeichen; `null`, wenn die Datei fehlt. */
  read(file: string, max: number): Promise<string | null>;
  /** Zeit je Datei: letzter Commit, wenn eingecheckt, sonst Änderungszeit; fehlende Dateien fehlen in der Antwort. */
  times(root: string, files: readonly string[]): Promise<Map<string, string>>;
  /** Skill-Namen des Projekts (Ordner mit `SKILL.md`). */
  skills(root: string): Promise<string[]>;
}

/** Was der Leser braucht; `ProjectMemoryDeps` in `index.ts` ist dasselbe als Fabrik-Parameter (D4). */
export interface ReadDeps {
  /** Die Orte, die die Learning-Loop dem Agenten nennt (ADR-0187); `null`, wenn sie nicht bestimmbar sind. */
  places: (project: string) => LearningPlaces | null;
  files: MemoryFiles;
  now: () => string;
}
