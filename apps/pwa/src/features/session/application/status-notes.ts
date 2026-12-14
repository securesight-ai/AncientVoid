/** Persönliche Arbeitsnotiz je Session (gerätelokal): Meldungen an die offene Ansicht. */
import { sessionDevice } from "./frame.ts";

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
  return sessionDevice().readStatusNote(id);
}

export function saveStatusNote(id: string, text: string): void {
  sessionDevice().writeStatusNote(id, text);
  for (const fn of noteListeners) fn();
}
