/** EPIC-P128 T128.6: angeheftete Notizen je Ordner und zuletzt genutzte Ordner, nur auf diesem Gerät. */
export interface VaultPrefs {
  pins: Record<string, string[]>;
  folders: string[];
}

export const NO_PREFS: VaultPrefs = { pins: {}, folders: [] };
const MAX_FOLDERS = 6;

export function rememberFolder(prefs: VaultPrefs, root: string): VaultPrefs {
  if (prefs.folders[0] === root) return prefs;
  return { ...prefs, folders: [root, ...prefs.folders.filter((f) => f !== root)].slice(0, MAX_FOLDERS) };
}

export function togglePin(prefs: VaultPrefs, root: string, path: string): VaultPrefs {
  const pins = prefs.pins[root] ?? [];
  return { ...prefs, pins: { ...prefs.pins, [root]: pins.includes(path) ? pins.filter((p) => p !== path) : [...pins, path] } };
}

/** Angeheftete zuerst in ihrer Reihenfolge, der Rest wie geliefert. */
export function pinnedFirst<T extends { path: string }>(files: T[], pins: readonly string[]): T[] {
  if (!pins.length) return files;
  const pinned = pins.flatMap((path) => files.filter((f) => f.path === path));
  return [...pinned, ...files.filter((f) => !pins.includes(f.path))];
}
