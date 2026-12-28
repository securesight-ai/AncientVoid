import type { NetzStore } from "../application/ports.ts";

/** Gerätelokal, versioniert (Muster release-notes) — keine neue Session-Wahrheit. */
export const netzStore: NetzStore = {
  read: (key) => localStorage.getItem(key),
  write: (key, value) => localStorage.setItem(key, value),
};
