/**
 * EPIC-P109 T109.6: Tour-Signal an die einbettende Seite. Nur im Rahmen aktiv; meldet Start,
 * normalisierte Routen und Demo-Ereignisse und folgt „navigate“ von erlaubten Ursprüngen.
 */
import { normalizeRoute, parentOrigins, parseInbound, tourMessage, type DemoEvent, type TourOutMessage } from "../domain/tour.ts";

export interface TourSignal {
  emit(e: DemoEvent): void;
}

export function installTourSignal(version: string): TourSignal {
  if (window.parent === window) return { emit: () => undefined };
  const allowed = parentOrigins(location.origin, import.meta.env.VITE_DEMO_PARENT_ORIGINS as string | undefined);
  const post = (msg: TourOutMessage) => {
    // Zustellung nur, wenn das Elternfenster genau diesen Ursprung hat (AC-P109-4).
    for (const origin of allowed) {
      try {
        window.parent.postMessage(msg, origin);
      } catch {
        /* fremder Ursprung: still verworfen */
      }
    }
  };
  let last = "";
  const route = () => {
    const r = normalizeRoute(location.hash || "#/");
    if (r === last) return;
    last = r;
    post(tourMessage({ type: "route", route: r }));
  };
  window.addEventListener("hashchange", route);
  window.addEventListener("popstate", route);
  // Die App setzt Routen auch per pushState/replaceState (PC-Kacheln, Fokuswechsel) — das löst
  // kein hashchange aus. Nach jedem Aufruf die Route neu melden (gleiche Route: dedupliziert).
  for (const name of ["pushState", "replaceState"] as const) {
    const original = history[name].bind(history);
    history[name] = (...args: Parameters<History["pushState"]>) => {
      original(...args);
      queueMicrotask(route);
    };
  }
  window.addEventListener("message", (e) => {
    if (e.source !== window.parent) return;
    const cmd = parseInbound(e.data, e.origin, allowed);
    if (cmd && location.hash !== cmd.route) location.hash = cmd.route;
  });
  post(tourMessage({ type: "ready", version }));
  route();
  return { emit: (name) => post(tourMessage({ type: "event", name })) };
}
