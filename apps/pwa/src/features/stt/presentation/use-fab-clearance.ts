import { useEffect } from "preact/hooks";
import { placeFabAvoiding, type FabRect } from "./fab-clearance.ts";
import { onUiZoomChange, uiZoom, type FabPos } from "./fab-position.ts";

type Ref<T> = { current: T };

interface Args {
  pos: FabPos;
  posRef: Ref<FabPos>;
  frame: Ref<{ w: number; h: number }>;
  drag: Ref<object | null>;
  userPlaced: Ref<boolean>;
  setAusweg: (next: ((prev: { base: FabPos; pos: FabPos } | null) => { base: FabPos; pos: FabPos } | null) | null) => void;
  setVerdeckt: (hidden: boolean) => void;
}

/** BUG-0199: der Knopf weicht Bedienelementen aus, die er sonst zudecken würde. */
export function useFabClearance({ pos, posRef, frame, drag, userPlaced, setAusweg, setVerdeckt }: Args): void {
  useEffect(() => {
    // Der FAB deckt nichts zu: trifft seine Flaeche ein interaktives Element, weicht er auf
    // die naechste freie Stelle aus; ist alles belegt, verschwindet er (und kommt beim
    // Weiterscrollen wieder). Getestet wird per Touch-Trefferprobe, nicht per Geometrie —
    // nur die beweist, dass der Tipp wirklich beim Control ankaeme.
    // Der FAB deckt nichts zu: trifft seine Flaeche den Mittelpunkt eines Bedienelements,
    // weicht er auf die naechste freie Stelle aus; ist alles belegt, verschwindet er (und
    // kommt beim Weiterscrollen wieder). Geprueft wird per Touch-Trefferprobe am Control —
    // nur die beweist, dass der Tipp dort ankaeme (Bug: eigene Mitte zu testen fuehrt immer
    // auf den FAB selbst und heisst „frei“).
    let controls: HTMLElement[] = [];
    const collect = () => {
      controls = Array.from(
        document.querySelectorAll<HTMLElement>(
          'input, select, textarea, button, a[href], [role="switch"], [role="button"], [role="checkbox"], [role="slider"], summary',
        ),
      );
    };
    // Belegt ist ein Kandidat, wenn der Mittelpunkt eines sichtbaren Bedienelements in
    // seiner 64x64-Flaeche liegt — der FAB liegt als festes Element obenauf, also deckt er
    // es zu. Reine Geometrie (kein Trefferertest im laufenden Stand): der Kandidat ist ja
    // gerade noch nicht die wirkliche Position, sonst pruefte man gegen den FAB von vorher.
    const blockedAt = (r: FabRect, zoom: number): boolean => {
      for (const el of controls) {
        if (el.closest("[data-nyx-fab]")) continue;
        const c = el.getBoundingClientRect();
        if (c.width === 0 || c.height === 0) continue;
        const cx = (c.x + c.width / 2) / zoom;
        const cy = (c.y + c.height / 2) / zoom;
        if (cx < r.x || cx > r.x + r.w || cy < r.y || cy > r.y + r.h) continue;
        return true;
      }
      return false;
    };

    let wartend = 0;
    const pruefen = () => {
      if (drag.current) return;
      // Tastatur offen (sichtbare Hoehe unter dem stabilen Rahmen): nichts verschieben —
      // der FAB bleibt an derselben Stelle, das Ausweichen kehrt mit der Tastatur zurueck.
      if (window.innerHeight / uiZoom() < frame.current.h - 8) return;
      if (userPlaced.current) {
        setAusweg(null);
        setVerdeckt(false);
        return;
      }
      collect(); // frisch: beim Scrollen kommen neue Controls ins Bild
      const base = posRef.current;
      const fund = placeFabAvoiding(base, (r) => blockedAt(r, uiZoom()), frame.current.w, frame.current.h);
      const next = fund.moved && fund.pos ? { base, pos: fund.pos } : null;
      setAusweg((prev) => (prev && next && prev.base.x === base.x && prev.base.y === base.y && prev.pos.x === next.pos.x && prev.pos.y === next.pos.y ? prev : next));
      setVerdeckt(fund.pos === null);
    };
    const spaeter = () => {
      if (wartend) clearTimeout(wartend);
      // Nachrollen abwarten: eine Messung pro Scroll-Schub reicht, und sie muss den
      // frischen Control-Stand sehen.
      wartend = window.setTimeout(() => {
        wartend = 0;
        pruefen();
      }, 140);
    };

    pruefen();
    // BUG-0283: Scroll-Events blubbern nicht — die Übersichtsliste (BUG-0099) und der
    // Chat-Verlauf scrollen intern, window-scroll feuert dort nie. Capture am Dokument
    // sieht jeden Scroller; der MutationObserver fängt datengetriebene Umbrüche
    // (Abschnittswechsel, wachsender Verlauf), die ohne jedes Event Karten unter den
    // FAB schieben. Beides läuft in dieselbe Entprellung.
    document.addEventListener("scroll", spaeter, { capture: true, passive: true });
    const umbreche = new MutationObserver(spaeter);
    umbreche.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", spaeter);
    window.addEventListener("hashchange", spaeter);
    const offZoom = onUiZoomChange(spaeter);
    const timers = [200, 800, 2000].map((ms) => window.setTimeout(pruefen, ms));
    return () => {
      clearTimeout(wartend);
      timers.forEach(clearTimeout);
      umbreche.disconnect();
      offZoom();
      document.removeEventListener("scroll", spaeter, { capture: true });
      window.removeEventListener("resize", spaeter);
      window.removeEventListener("hashchange", spaeter);
    };
  }, [pos]);
}
