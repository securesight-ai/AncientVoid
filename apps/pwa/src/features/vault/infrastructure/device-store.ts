import { NO_PREFS, type VaultPrefs } from "../domain/prefs.ts";
import type { NoteDraft, VaultDeviceStore } from "../application/ports.ts";

const PREFS = "ancientvoid.vault.prefs.v1";
const DRAFT = "ancientvoid.vault.draft:";

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []);

function parse(key: string): Record<string, unknown> | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** False, wenn der Speicher voll oder gesperrt ist. */
function put(key: string, value: unknown): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const draftKey = (root: string, path: string) => `${DRAFT}${root}\n${path}`;

export const vaultDeviceStore: VaultDeviceStore = {
  readPrefs() {
    const raw = parse(PREFS);
    if (!raw) return NO_PREFS;
    const pins = raw.pins !== null && typeof raw.pins === "object" ? raw.pins : {};
    return { pins: Object.fromEntries(Object.entries(pins).map(([root, list]) => [root, strings(list)])), folders: strings(raw.folders) } satisfies VaultPrefs;
  },
  writePrefs: (prefs) => void put(PREFS, prefs),
  readDraft(root, path) {
    const raw = parse(draftKey(root, path));
    return raw && typeof raw.text === "string" && typeof raw.revision === "string" ? ({ text: raw.text, revision: raw.revision } satisfies NoteDraft) : null;
  },
  writeDraft: (root, path, draft) => put(draftKey(root, path), draft),
};
