/** Länger wartet niemand auf das Ziel — danach bleibt der Fokus, wo er ist. */
const GIVE_UP_MS = 3_000;

const inTile = (tile: number | null, what: string) => (tile === null ? what : `[data-tile="${tile}"] ${what}`);

/**
 * EPIC-P128 T128.3: nach dem Wählen einer Session ins Antwortfeld ihres Fensters. Die Kachel lädt die Session erst
 * und baut das Feld dabei neu auf, deshalb wird bis zum Ablauf nachgefasst. Jede eigene Eingabe beendet das sofort:
 * wer inzwischen woanders tippt, verliert seinen Fokus nicht. Rückgabe räumt auf. `tile` fehlt am Handy.
 */
export function focusComposerSoon(tile: number | null): () => void {
  return focusSoon(() => document.querySelector<HTMLElement>(inTile(tile, ".composer textarea")));
}

/**
 * Zur offenen Anfrage: bei einer Frage auf die erste Antwort (Ziffern wählen, Enter sendet), sonst auf die Karte.
 * Nie auf „Erlauben“ selbst: eine Freigabe soll kein Enter aus Versehen sein (AC-P128-12).
 */
export function focusRequestSoon(tile: number | null): () => void {
  return focusSoon(() => {
    const card = [...document.querySelectorAll<HTMLElement>(inTile(tile, ".approval-card"))].find((el) => el.querySelector(".approval-actions"));
    if (!card) return null;
    card.scrollIntoView({ block: "nearest" });
    const choice = card.querySelector<HTMLElement>(".choice");
    if (!choice) card.tabIndex = -1;
    return choice ?? card;
  });
}

function focusSoon(find: () => HTMLElement | null): () => void {
  const reach = () => {
    const el = find();
    if (el && document.activeElement !== el) el.focus({ preventScroll: true });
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
