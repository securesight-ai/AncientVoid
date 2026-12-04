const key = (id: string) => `ancientvoid.status-note.${id}`;

const noteListeners = new Set<() => void>();
const openListeners = new Set<() => void>();

/** P101 T101.12: Modul-lokal statt window-CustomEvent. */
export function subscribeStatusNotes(fn: () => void): () => void {
  noteListeners.add(fn);
  return () => {
    noteListeners.delete(fn);
  };
}

export function subscribeOpenStatusNote(fn: () => void): () => void {
  openListeners.add(fn);
  return () => {
    openListeners.delete(fn);
  };
}

export function requestOpenStatusNote(): void {
  for (const fn of openListeners) fn();
}

export function readStatusNote(id: string): string {
  return (localStorage.getItem(key(id)) ?? "").slice(0, 400);
}
export function saveStatusNote(id: string, text: string): void {
  if (text.trim()) localStorage.setItem(key(id), text.slice(0, 400));
  else localStorage.removeItem(key(id));
  for (const fn of noteListeners) fn();
}
