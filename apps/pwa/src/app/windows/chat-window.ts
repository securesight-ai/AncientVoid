import { openPopout } from "./windows.ts";

/**
 * Seitenleiste → Chat: die Chat-Fläche als eigenes Fenster, etwa für einen zweiten Bildschirm. Ist es schon offen,
 * kommt es nach vorn. Blockiert der Browser Pop-ups, öffnet sich der Chat im selben Fenster (`fallback`).
 */
export function openChatWindow(fallback: () => void): void {
  void openPopout({ kind: "chat" }).then((result) => {
    if (result === "blocked") fallback();
  });
}
