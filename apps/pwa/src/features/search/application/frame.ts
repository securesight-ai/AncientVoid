/** P112 T112.89 — injizierte Ports für search. */
import type { SearchApiPort, SearchShell } from "./ports.ts";

export type SearchFrame = { api: SearchApiPort; shell: SearchShell };

let wired: SearchFrame | null = null;

export function wireSearch(frame: SearchFrame): void {
  if (wired) throw new Error("search already wired");
  wired = frame;
}

export function resetSearch(): void {
  wired = null;
}

export function searchFrame(): SearchFrame {
  if (!wired) throw new Error("search not wired");
  return wired;
}
