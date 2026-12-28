import { useEffect, useLayoutEffect } from "preact/hooks";
import { onLayerOpen } from "./layers.ts";
import { tileRefOf } from "./tile-ref.ts";
import { focusOpenSession, isLayoutFixed, openContentTile, openInNewTile, visibleTiles, type TileRef } from "./workspace/tiles.ts";
import { onWorkspaceOpen } from "./workspace/open-content.ts";
import type { RouteState } from "./use-hash-route.ts";
import type { WorkspaceLive } from "./use-workspace.ts";

/** Every route has its own remembered target. Existing cards never consume new route props. */
export function useRouteTile(deps: { latest: WorkspaceLive; wide: boolean; route: RouteState }) {
  const { latest, wide, route } = deps;
  // Vor dem Zeichnen: ein verspäteter Effekt holte den Fokus zurück, wenn dazwischen Alt+1 kam.
  useLayoutEffect(() => {
    if (!wide) return;
    const current = latest.current.ws;
    let ref: TileRef;
    if (route.view === "app") {
      // EPIC-P115: die App-Seite füllt wie eine Werkzeugseite eine Karte; die Kennung ist ihr Ziel.
      latest.current.changeWorkspace(openInNewTile(current, { sessionId: "", content: { kind: "app", appId: route.appId } }));
      return;
    }
    if (route.view === "tail") {
      // EPIC-P119 T119.6: `#/sessions/<id>/browser` öffnet den Arbeitsplatz als Kachel (Menüeintrag entfällt).
      if (route.browser) {
        let ws = openInNewTile(current, tileRefOf(route.session));
        ws = openInNewTile(ws, { ...tileRefOf(route.session), content: { kind: "browser" } });
        latest.current.changeWorkspace(ws);
        return;
      }
      const deep = !!(route.tab || route.code || route.seq !== undefined);
      ref = { ...tileRefOf(route.session), ...(deep ? { content: { kind: "session" as const, tab: route.code ? "code" as const : route.tab ?? "chat", ...(route.file ? { file: route.file } : {}), ...(route.code ? { code: route.code } : {}), ...(route.seq !== undefined ? { seq: route.seq, seqAt: Date.now() } : {}) } } : {}) };
      // Listen-/Session-Wechsel: schon offene Karte fokussieren, statt Tab-Default als neue Kachel.
      if (!deep) {
        const focused = focusOpenSession(current, ref);
        if (focused) {
          latest.current.changeWorkspace(focused);
          return;
        }
      }
    } else {
      // BUG-0291: „Neue Session“ öffnet am breiten Bildschirm keine Kachel —
      // das Modal (unten gerendert) liegt über allem, das Raster
      // bleibt unangetastet. Übersicht bleibt Listenziel (K1-Weg).
      if (route.view !== "list" || route.page === "dashboard" || route.page === "new") return;
      ref = { sessionId: "", content: { kind: "page", page: route.page, ...(route.vaultFile ? { vaultFile: route.vaultFile } : {}), ...(route.vaultTab ? { vaultTab: route.vaultTab } : {}), ...(route.statTab ? { statTab: route.statTab } : {}), hash: location.hash } };
    }
    latest.current.changeWorkspace(openInNewTile(current, ref));
  }, [wide, route]);
  useEffect(() => {
    if (!wide) return;
    const open = (ref: TileRef) => {
      const current = latest.current.ws;
      const search = ref.content?.kind === "search";
      const tiles = visibleTiles(current);
      if (search && isLayoutFixed(current) && tiles.every(Boolean) &&
          !tiles.some((tile) => tile?.content?.kind === "search")) return false;
      const next = openContentTile(current, ref);
      // Search operates on the current card's command fields, just as the phone dialog does.
      latest.current.changeWorkspace(search ? { ...next, focus: current.focus } : next);
      if (search) document.querySelector<HTMLInputElement>(".command-card input")?.focus();
      return true;
    };
    const off = onWorkspaceOpen(open);
    const layer = (kind: "browser" | "devices") => onLayerOpen(kind, () => {
      const ref = visibleTiles(latest.current.ws)[latest.current.ws.focus];
      open({ sessionId: ref?.sessionId ?? "", ...(ref?.hostId ? { hostId: ref.hostId } : {}), content: { kind } });
    });
    const browser = layer("browser");
    const devices = layer("devices");
    return () => { off(); browser(); devices(); };
  }, [wide]);
}
