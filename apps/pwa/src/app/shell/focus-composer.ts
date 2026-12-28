/** Länger wartet niemand auf das Antwortfeld — danach bleibt der Fokus, wo er ist. */
const GIVE_UP_MS = 3_000;

/**
 * EPIC-P128 T128.3: nach dem Wählen einer Session ins Antwortfeld ihres Fensters. Die Kachel lädt die Session erst
 * und baut das Feld dabei neu auf, deshalb wird bis zum Ablauf nachgefasst. Jede eigene Eingabe beendet das sofort:
 * wer inzwischen woanders tippt, verliert seinen Fokus nicht. Rückgabe räumt auf.
 */
export function focusComposerSoon(tile: number): () => void {
  const reach = () => {
    const field = document.querySelector<HTMLTextAreaElement>(`[data-tile="${tile}"] .composer textarea`);
    if (field && document.activeElement !== field) field.focus({ preventScroll: true });
  };
  const watch = new MutationObserver(reach);
  const stop = () => {
    clearTimeout(timer);
    watch.disconnect();
    window.removeEventListener("pointerdown", stop, true);
    window.removeEventListener("keydown", stop, true);
  };
  const timer = setTimeout(stop, GIVE_UP_MS);
  window.addEventListener("pointerdown", stop, true);
  window.addEventListener("keydown", stop, true);
  watch.observe(document.body, { childList: true, subtree: true });
  reach();
  return stop;
}
