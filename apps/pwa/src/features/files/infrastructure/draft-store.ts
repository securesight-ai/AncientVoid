import type { FileDraft, FileDraftStore } from "../application/ports.ts";

const PREFIX = "ancientvoid.file-draft:";

/** Entwürfe nur für diesen Tab: Dateien können Geheimnisse enthalten und sollen nicht dauerhaft im Browser liegen. */
export const fileDraftStore: FileDraftStore = {
  read(key) {
    try {
      const raw = JSON.parse(sessionStorage.getItem(PREFIX + key) ?? "null") as Partial<FileDraft> | null;
      return raw && typeof raw.text === "string" && typeof raw.revision === "string" ? { text: raw.text, revision: raw.revision } : null;
    } catch {
      return null;
    }
  },
  write(key, draft) {
    try {
      if (draft) sessionStorage.setItem(PREFIX + key, JSON.stringify(draft));
      else sessionStorage.removeItem(PREFIX + key);
    } catch {
      // Speicher voll oder gesperrt: der Text steht weiter im Editor
    }
  },
};
