import type { ReleaseNotesPrefs } from "../domain/release-notes-model.ts";

const KEY = "ancientvoid.releasenotes.v1";

/** Gerätelokal, versioniert — keine neue Session-Wahrheit (Muster git-model.ts, ADR-0058 §6). */
export function loadReleaseNotesPrefs(): ReleaseNotesPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<ReleaseNotesPrefs> | null;
    if (!raw) return { project: null };
    return { project: typeof raw.project === "string" ? raw.project : null };
  } catch {
    return { project: null };
  }
}

export function saveReleaseNotesPrefs(prefs: ReleaseNotesPrefs): void {
  localStorage.setItem(KEY, JSON.stringify(prefs));
}
