import { useEffect, useState } from "preact/hooks";
import { rememberFolder, togglePin } from "../domain/prefs.ts";
import { useVaultFrame } from "./frame-context.ts";

/** Angeheftete Notizen und zuletzt genutzte Ordner dieses Geräts (T128.6). */
export function useVaultPrefs(root: string | null) {
  const { device } = useVaultFrame();
  const [prefs, setPrefs] = useState(() => device.readPrefs());
  const change = (next: typeof prefs) => {
    device.writePrefs(next);
    setPrefs(next);
  };
  useEffect(() => {
    // Frisch lesen: ein anderes Fenster kann inzwischen angeheftet haben.
    if (root) change(rememberFolder(device.readPrefs(), root));
  }, [root]);
  return {
    folders: prefs.folders,
    pins: (root && prefs.pins[root]) || [],
    toggle: (path: string) => { if (root) change(togglePin(device.readPrefs(), root, path)); },
  };
}
