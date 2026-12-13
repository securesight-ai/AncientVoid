/** Kopie aus shared/project-name.ts (EPIC-P112 T112.66). */
const segments = (path: string) => path.split(/[\\/]/).filter(Boolean);

export function projectName(path: string): string {
  return segments(path).pop() ?? path;
}
