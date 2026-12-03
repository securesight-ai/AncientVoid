/**
 * K10: woher stammt eine Hub-Antwort? X-AncientVoid-Cached-At setzt der Service
 * Worker, wenn er offline die zuletzt gespeicherte Projektion ausliefert. Eine
 * erfolgreiche Antwort ohne den Marker ist live — auch dann, wenn vorher eine
 * gecachte kam (Netz kann an sein, während der Hub down war; das „online”-Event
 * des Browsers feuert in dem Fall nie). Die UI zeigt/leert ihre „Daten vom …"-
 * Meldung nach genau diesen Events.
 */
export function announceDataFreshness(res: Response): void {
  const cachedAt = res.headers.get("X-AncientVoid-Cached-At");
  if (cachedAt) {
    document.dispatchEvent(new CustomEvent("ancientvoid:stale-data", { detail: cachedAt }));
  } else if (res.ok) {
    document.dispatchEvent(new CustomEvent("ancientvoid:fresh-data"));
  }
}
