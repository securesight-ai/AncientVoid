import { useEffect } from "preact/hooks";
import { pageHash } from "./route.ts";
import { registerShortcut } from "./shortcut-registry.ts";

/** EPIC-P51 T51.6: globale View-Wechsel über die Shortcut-Registry. Alt+←/→
 * nutzen die Ansichts-Historie; selbst wenn der Browser sie konsumiert,
 * passiert genau das Gewünschte (Browser-Historie = AV-Hash-Historie). */
export function useViewShortcuts() {
  useEffect(() => {
    const offs = [
      registerShortcut("view.home", (e) => {
        e.preventDefault();
        location.hash = pageHash("dashboard");
      }),
      registerShortcut("view.back", (e) => {
        e.preventDefault();
        history.back();
      }),
      registerShortcut("view.forward", (e) => {
        e.preventDefault();
        history.forward();
      }),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, []);
}
