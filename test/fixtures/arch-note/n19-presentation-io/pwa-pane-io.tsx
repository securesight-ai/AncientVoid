// Beispiel N19 (T112.118): presentation liest und schreibt den Storage selbst.
export function letzteSuche(): string[] {
  const raw = localStorage.getItem("letzte-suche") ?? "[]";
  return JSON.parse(raw) as string[];
}

export function merkeSuche(begriff: string): void {
  localStorage.setItem("letzte-suche", JSON.stringify([begriff]));
}
