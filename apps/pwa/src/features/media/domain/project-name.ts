/**
 * Anzeigename eines Projektpfads. Getrennt wird an `/` und `\`, weil der Hub unter
 * Windows `\` meldet (BUG-0196). Entspricht `projectName` in `shared/project-name.ts`;
 * das Feature importiert außerhalb der Allowlist nichts aus `shared/` (ADR-0146).
 */
const segments = (path: string) => path.split(/[\\/]/).filter(Boolean);

export function projectName(path: string): string {
  return segments(path).pop() ?? path;
}
