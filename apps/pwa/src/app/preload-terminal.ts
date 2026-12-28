/**
 * sim/P0036: Das Terminal lädt erst beim Öffnen (T113.8). Nach dem Start lädt die App es im Leerlauf vor: Ein Tab,
 * der vor einem Hub-Update geöffnet wurde, hat es dann schon im Speicher, und der Service Worker hält es für offline
 * vor. Der Browser lädt dasselbe Modul nur einmal; `TerminalEntry` bekommt es danach sofort.
 * Laufende Animationen lassen den Browser nie ganz ruhen, deshalb spätestens nach 3 s.
 */
export function preloadTerminalWhenIdle(): void {
  // Scheitert es, versucht es das Öffnen des Terminals noch einmal und zeigt dann den Hinweis.
  const load = () => void import("../features/terminal/presentation/TerminalPage.tsx").catch(() => undefined);
  if (window.requestIdleCallback) window.requestIdleCallback(load, { timeout: 3000 });
  else window.setTimeout(load, 2000);
}
