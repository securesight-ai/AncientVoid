/**
 * EPIC-P106 T106.75: die zentrale Pfadprüfung gehört `modules/workspace` (dort
 * sitzt die Wurzel-Erlaubnis). Das Feature kennt sie nur als Form und bekommt
 * sie durch die Composition — ein Import aus dem Kern wäre Regel-3-Verstoß.
 */
export interface ProjectPathGuard {
  (projectPath: string, roots: readonly string[]): Promise<boolean>;
}
