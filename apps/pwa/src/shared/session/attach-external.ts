/**
 * ADR-0093: ein Bild aus der Ablage an die Session anhängen. Die Anhang-Route gehört
 * zum Composer (Büroklammer), die Ablage ist appweit — deshalb Abonnenten statt
 * Import über die Paketgrenze hinweg.
 */
const listeners = new Set<(file: File) => void>();

export function requestAttach(file: File): void {
  for (const fn of listeners) fn(file);
}

export function onExternalAttach(cb: (file: File) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
