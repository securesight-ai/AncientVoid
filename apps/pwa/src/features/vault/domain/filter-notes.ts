/** Filtert Vault-Dateien nach Pfad/Dateiname (reine Domäne). */
export function filterNotes<T extends { path: string }>(files: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return files;
  return files.filter(
    (f) => f.path.toLowerCase().includes(q) || (f.path.split("/").pop() ?? "").toLowerCase().includes(q),
  );
}
