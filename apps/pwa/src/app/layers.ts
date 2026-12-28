/**
 * EPIC-P43 (Kleinkram-Regel 6, „Nichts liegt über dem Inhalt“): Dateibaum, Browser-Arbeitsplatz und
 * Android-Geräte haben keine Randlaschen mehr. Geöffnet werden sie aus den Ansichten heraus — Reiter
 * „Befehle“ (Browser folgt einem laufenden Befehl oder der Adresse `…/browser`), Menü „Mehr“ der Session, am
 * Handy der Dock-Knopf „Dateibaum“ (Nutzerentscheid 21.12.2026, vorher globales „Mehr“) —, die Ebenen selbst bleiben in main.tsx.
 * (Die frühere globale Git-Struktur-Ebene ist entfernt — der Session-Tab „Git“ bleibt der Weg.)
 * EPIC-P128 T128.3: „sessions“ ist das Kartenraster über dem Arbeitsplatz (shell/SessionsLayer.tsx).
 * T128.17: „desk“ öffnet einen weiteren Bildschirm (desks/use-desks.ts).
 */
export type LayerKind = "files" | "browser" | "devices" | "sessions" | "desk";

const listeners = new Set<(kind: LayerKind) => void>();

export function openLayer(kind: LayerKind): void {
  for (const fn of listeners) fn(kind);
}

/** P101 T101.12: Modul-lokal statt window-CustomEvent. */
export function onLayerOpen(kind: LayerKind, cb: () => void): () => void {
  const on = (opened: LayerKind) => {
    if (opened === kind) cb();
  };
  listeners.add(on);
  return () => {
    listeners.delete(on);
  };
}
