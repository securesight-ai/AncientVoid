import type { TileRef } from "./tiles.ts";

const handlers = new Set<(ref: TileRef) => boolean>();

/** A mounted grid claims the request; phone and popout callers keep their existing fallback. */
export function openWorkspaceContent(ref: TileRef): boolean {
  for (const open of handlers) {
    if (open(ref)) return true;
  }
  return false;
}

/** P101 T101.12: Modul-lokal statt cancelable CustomEvent. */
export function onWorkspaceOpen(open: (ref: TileRef) => boolean): () => void {
  handlers.add(open);
  return () => {
    handlers.delete(open);
  };
}
