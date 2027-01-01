import { openPopout } from "./windows.ts";

/**
 * BUG-0525: Handy und Tablet kennen kein zweites Fenster. `window.open` legt dort eine Seite vor die App, und kein Knopf bekommt sie
 * wieder weg. Die Breite sagt das nicht: Ein aufgeklapptes Foldable ist breit genug für die Seitenleiste.
 */
export const chatOpensWindow = (): boolean => !matchMedia("(pointer: coarse)").matches;

/**
 * Seitenleiste → Chat: am PC als eigenes Fenster, etwa für einen zweiten Bildschirm. Ist es schon offen, kommt es nach vorn.
 * Am Touch-Gerät und wenn der Browser Pop-ups blockiert, öffnet sich der Chat in der App (`inPlace`).
 */
export function openChatWindow(inPlace: () => void): void {
  if (!chatOpensWindow()) return inPlace();
  void openPopout({ kind: "chat" }).then((result) => {
    if (result === "blocked") inPlace();
  });
}
