import { useRef, useState } from "preact/hooks";
import { rememberSession } from "../shared/session/current.ts";
import { popEntry, rememberView } from "./nav-history.ts";
import { contentHash, warVorwaertsSchritt } from "./workspace/content.ts";
import { focusTile, restoreTile, serializeWorkspace, visibleTiles, type TileRef, type Workspace } from "./workspace/tiles.ts";
import { deskKey, deskNo, readDesk, workspaceKey } from "./desks/desks.ts";
import { deskOf } from "./desks/live.ts";
import { defaultSessionRef } from "./tile-ref.ts";

const LIST_COLLAPSED_KEY = "ancientvoid.listCollapsed";

/** Der Workspace-Stand hinter einer Referenz: Kanal-Handler (Einstellungen, eigene Fenster,
 * Route) laufen darüber, damit sie immer den neuesten Stand sehen. */
export type WorkspaceLive = { current: { ws: Workspace; changeWorkspace: (next: Workspace) => void } };

/** Kachel-Arbeitsplatz dieses Geräts: Layout, Kacheln, Fokus und eingeklappte Liste —
 * gespeichert in localStorage; `changeWorkspace` ist der eine Weg, ihn zu ändern. */
export function useWorkspace(deps: { letzterHash: { current: string } }) {
  const { letzterHash } = deps;
  // EPIC-P18 T18.5: layout and tiles are this device's choice; the hash
  // follows the focused tile (replaceState: focus moves are no history).
  const [listCollapsed, setListCollapsed] = useState(() => localStorage.getItem(deskKey(LIST_COLLAPSED_KEY)) === "1");
  const [ws, setWs] = useState(() => {
    const stored = readDesk(localStorage, deskNo());
    return { ...stored, slots: stored.slots.map((ref) => ref ? defaultSessionRef(ref) : null) };
  });
  const changeWorkspace = (next: Workspace) => {
    // Navigations-Historie: Jeder Wechsel der sichtbaren Ansicht merkt den
    // Zustand davor (Hash + Kachel-Referenz). Schließen/Lösen einer Kachel
    // stellt genau ihn wieder her — auch den Fall, in dem eine überlagernde
    // Seite (z. B. Notizen) im fixierten Raster die Session-Kachel ersetzt
    // hat: deren Referenz inkl. Reiter kommt zurück in den freien Slot.
    const before = ws.slots.filter(Boolean).length;
    const after = next.slots.filter(Boolean).length;
    let restored = next;
    let vorwaerts = false;
    if (after < before) {
      for (let guard = 0; guard < 8; guard++) {
        const entry = popEntry();
        if (entry === null) break;
        const ref = entry.tileRef as TileRef | undefined;
        const at = visibleTiles(restored).findIndex((t) => t !== null && contentHash(t) === entry.hash);
        if (at >= 0) {
          if (at !== restored.focus) restored = focusTile(restored, at);
          break;
        }
        // EPIC-P128 T128.18: was inzwischen auf einem anderen Bildschirm liegt, holt Schließen nicht zurück.
        if (ref?.sessionId && deskOf(ref) !== null) continue;
        if (ref !== undefined) {
          restored = restoreTile(restored, ref);
          break;
        }
        // gemerkte Ansicht ist selbst zu — weiter zurueck
      }
    } else if (contentHash(visibleTiles(restored)[restored.focus]) !== contentHash(visibleTiles(ws)[ws.focus])) {
      rememberView(contentHash(visibleTiles(ws)[ws.focus]), visibleTiles(ws)[ws.focus] ?? undefined);
      // Nur was in keiner offenen Kachel steckt, ist ein Vorwärtsschritt. Der Sprung auf
      // eine Kachel, die diese Ansicht schon zeigt (Alt+1/2/3, Klick auf eine offene Karte),
      // darf die Historie nicht füllen — sonst steht sie voller Schritte, die niemand
      // „vor“ besucht hat.
      vorwaerts = warVorwaertsSchritt(before, after, visibleTiles(restored)[restored.focus], visibleTiles(ws));
    }
    setWs(restored);
    localStorage.setItem(workspaceKey(), serializeWorkspace(restored));
    const focused = visibleTiles(restored)[restored.focus];
    rememberSession(focused?.sessionId ? focused : null);
    const hash = contentHash(focused);
    // Each card owns its target, so focusing a chat must also clear another card's file suffix.
    // **Vor** dem Zurückknopf der Welt (Handy-Geste, Browser-Leiste, Alt+←) darf nur
    // stehen, was wirklich hintereinander besucht wurde. Nutzt eine neue Ansicht die
    // gleiche Kachel, war das bisher ein `replaceState` — die Historie blieb leer, und
    // Zurück warf Nutzer aus der App oder auf eine uralte Seite (Nutzerfund 24.11.2026:
    // „Zurück-Taste funktioniert nicht, ich muss die App schließen“). Fokus-Sprung auf
    // eine offene Kachel mit derselben Ansicht und Kachel-Schließen bleiben `replace`.
    if (location.hash !== hash) {
      if (vorwaerts) history.pushState(null, "", hash);
      else history.replaceState(null, "", hash);
    }
    letzterHash.current = hash;
  };
  // EPIC-P34 T34.10: eigene Fenster. Der Kanal-Handler läuft über Referenzen, damit er immer den neuesten Stand sieht.
  const latest = useRef({ ws, changeWorkspace });
  latest.current = { ws, changeWorkspace };
  const toggleListCollapsed = () =>
    setListCollapsed((v) => {
      localStorage.setItem(deskKey(LIST_COLLAPSED_KEY), v ? "0" : "1");
      return !v;
    });
  return { ws, changeWorkspace, latest, listCollapsed, toggleListCollapsed };
}
