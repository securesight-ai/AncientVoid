/** So lange darf eine Anfrage den Takt aufhalten; danach zählt sie als verloren (eingefrorene Seite, totes Netz). */
const GIVE_UP_MS = 10_000;

/**
 * Regelmäßig nachfragen, ohne sich zu überholen: läuft noch eine Anfrage, fällt der Takt aus. Bei
 * verdecktem Dokument ruht das Nachfragen; wird es sichtbar, geht sofort eine Anfrage los. Nur die
 * jüngste Antwort zählt, ein Fehlschlag der Anfrage lässt den Stand stehen (BUG-0045), der nächste Takt
 * holt nach. Ein Fehler beim Anwenden ist keiner der Anfrage und wird nicht verschluckt.
 */
export function startPoll<T>(load: () => Promise<T> | null, apply: (value: T) => void, everyMs: number, immediate = true): () => void {
  let run = 0;
  let since: number | null = null;
  const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";
  const fetchNow = () => {
    const request = load();
    if (!request) return;
    const mine = ++run;
    since = Date.now();
    request
      .then(
        (value) => {
          if (mine === run) apply(value);
        },
        () => undefined,
      )
      .finally(() => {
        if (mine === run) since = null;
      });
  };
  const tick = () => {
    if (hidden() || (since !== null && Date.now() - since < GIVE_UP_MS)) return;
    fetchNow();
  };
  const onVisibility = () => {
    if (!hidden()) fetchNow();
  };
  if (immediate && !hidden()) fetchNow();
  const timer = setInterval(tick, everyMs);
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);
  return () => {
    run = -1;
    clearInterval(timer);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
  };
}
