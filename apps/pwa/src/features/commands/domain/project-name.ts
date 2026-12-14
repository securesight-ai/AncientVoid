/**
 * Anzeigename eines Projektpfads — Feature-Kopie (kein shared/project-name, T112.84).
 * Hub meldet absolute Pfade; unter Windows mit `\`.
 */
const segments = (path: string) => path.split(/[\\/]/).filter(Boolean);

/** Letztes Segment: `C:\repos\website` und `/repos/website` → `website`. */
export function projectName(path: string): string {
  return segments(path).pop() ?? path;
}
