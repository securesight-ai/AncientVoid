import type { FilesState } from "../domain/files-model.ts";

const KEY = "ancientvoid.files.v1";

const defaultFilesState = (): FilesState => ({ width: 380, open: false, showIgnored: false, root: null, tabs: [], active: -1 });

/** Gerätelokal, versioniert — keine neue Session-Wahrheit (ADR-0058 §6). */
export function loadFilesState(): FilesState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<FilesState> | null;
    if (!raw) return defaultFilesState();
    return { ...defaultFilesState(), ...raw, width: Math.min(Math.max(Number(raw.width) || 380, 280), 1100) };
  } catch {
    return defaultFilesState();
  }
}

export function saveFilesState(state: FilesState): void {
  localStorage.setItem(KEY, JSON.stringify(state));
}
