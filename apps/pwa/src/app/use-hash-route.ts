import { useEffect, useRef, useState } from "preact/hooks";
import type { Page } from "./Dock.tsx";
import { peekView, popView, rememberView } from "./nav-history.ts";
import { parseAppHash, redirectLegacyRunHash, redirectLegacyStatHash, sessionLoadFailure, type CodeTarget, type SessionLoadFailure, type TailTab } from "./route.ts";
import { openWorkspaceContent } from "./workspace/open-content.ts";

/** Ansicht der App: Seite (Liste) oder Sitzung (Tail). `S` ist der Sitzungstyp, den die
 * Hub-API liefert — die Route selbst liest von ihr nur die Id. */
export type RouteState<S extends { id: string } = { id: string }> =
  { view: "list"; page: Page; vaultFile?: string; vaultTab?: "wissen"; statTab?: "hosts" | "metriken" | "inferenz" | "evaluation"; missing?: { sessionId: string; reason: SessionLoadFailure } } | { view: "tail"; session: S; code?: CodeTarget; tab?: TailTab; file?: string; seq?: number; browser?: true } | { view: "app"; appId: string } | { view: "chat"; sessionId?: string; seq?: number };

/** Adresse → Ansicht: `hashchange` (und einmalig nach dem Token-Gate) setzt die Ansicht,
 * ein Anhang-Deep-Link liegt über der Seite davor (Navigations-Historie). */
export function useHashRoute<S extends { id: string }>(deps: {
  ready: boolean;
  /** Sitzung eines Hosts nachladen; kommt aus main.tsx (`shared/api.ts` ist nur dort baseline). */
  hostApi: (hostId: string | null | undefined) => { session: (id: string) => Promise<S> };
}) {
  const { ready, hostApi } = deps;
  const [route, setRoute] = useState<RouteState<S>>({ view: "list", page: "dashboard" });

  // Ein Anhang-Deep-Link (`#/anhang/<id>` oder `…/sessions/<id>/anhang/<id>`) liegt UEBER
  // der jeweiligen Seite — der Link aus einer Agent-Nachricht oeffnet das Bild, Schliessen
  // fuehrt dorthin zurueck, wo man war (Navigations-Historie, shared/nav-history.ts).
  const [attachmentView, setAttachmentView] = useState<{ attachmentId: string; hostId: string | null } | null>(null);
  // Der zuletzt gesehene Hash. useWorkspace hält ihn mit, wenn es die Adresse selbst setzt.
  const letzterHash = useRef("#/");
  // Route-Referenz für den hashchange-Handler (der laeuft aus einem Effekt
  // mit [ready]-Deps und wuerde sonst einen veralteten Stand sehen).
  const routeRef = useRef<{ view: "list"; page: Page } | { view: "tail"; sessionId: string } | { view: "app"; appId: string } | { view: "chat" } | null>(null);

  useEffect(() => {
    if (!ready) return;
    // Browser-Zurück/-Vorwärts trägt die Historie schon selbst: Führt der
    // Schritt genau auf den gemerkten Zustand zurück, spiegelt die Historie
    // das (pop statt neuem Eintrag) — sonst dupliziert der Zurück-Knopf der
    // Session den Browser-Schritt.
    let fromPopstate = false;
    const onPop = () => {
      fromPopstate = true;
    };
    window.addEventListener("popstate", onPop);
    const openFromHash = () => {
      const navigated = fromPopstate;
      fromPopstate = false;
      // EPIC-P60 (AC-P60-1) / EPIC-P83 (ADR-0123 §5): alte `#/runs…`- und
      // `#/teams…`-Links permanent auf `#/swarms…` umleiten — der Hash-Replace löst einen neuen hashchange aus.
      const redirected = redirectLegacyRunHash(location.hash) ?? redirectLegacyStatHash(location.hash);
      if (redirected !== null && redirected !== location.hash) {
        location.hash = redirected;
        return;
      }
      const parsed = parseAppHash(location.hash);
      if (parsed.view === "attachment" || (parsed.view === "tail" && parsed.attachment)) {
        // Anhang ueber der Seite: der Zustand davor wird gemerkt (inkl.
        // Reiter/Tiefen-Hash), Schließen stellt exakt ihn wieder her.
        rememberView(letzterHash.current || "#/");
        setAttachmentView({ attachmentId: parsed.view === "attachment" ? parsed.attachmentId : parsed.attachment!, hostId: parsed.view === "tail" ? (parsed.hostId ?? null) : null });
        return;
      }
      setAttachmentView(null);
      // Navigations-Historie: der Wechsel in eine andere Ansicht (Session
      // ueber Seite, Seite ueber Session, Session ueber Session) merkt die
      // zuvor sichtbare — Zurueck-Knopf und Kachel-Schließen stellen sie wieder her.
      const newKey = parsed.view === "list" ? `page:${parsed.page}` : parsed.view === "tail" ? `tail:${parsed.sessionId}` : parsed.view === "app" ? `app:${parsed.appId}` : parsed.view;
      const prev = routeRef.current;
      const prevKey = prev === null ? null : prev.view === "list" ? `page:${prev.page}` : prev.view === "app" ? `app:${prev.appId}` : prev.view === "chat" ? "chat" : `tail:${prev.sessionId}`;
      if (navigated && peekView() === (location.hash || "#/")) popView();
      else if (prevKey !== newKey) rememberView(letzterHash.current || "#/");
      letzterHash.current = location.hash || "#/";
      if (parsed.view === "devices") {
        // EPIC-P42: `#/geraete` ist die Fenster-Route des Popouts; im Hauptfenster geht es zur Übersicht
        // (das Panel öffnet sich über den Geräte-Knopf).
        setRoute({ view: "list", page: "dashboard" });
        return;
      }
      if (parsed.view === "filetree") {
        // BUG-0128: `#/dateibaum` ist die Fenster-Route des Dateibaum-Popouts; im Hauptfenster geht es zur Übersicht.
        setRoute({ view: "list", page: "dashboard" });
        return;
      }
      if (parsed.view === "projectfile") {
        // EPIC-P46 T46.8: Tieflink/Fenster-Route für eine Datei aus einer Projekt-Wurzel; im Hauptfenster
        // öffnet sie das Raster als Karte (Handy: bestandsicherer Fallback auf die Übersicht).
        setRoute({ view: "list", page: "dashboard" });
        openWorkspaceContent({ sessionId: "", content: { kind: "file", target: `project=${encodeURIComponent(parsed.projectPath)}`, path: parsed.file }, ...(parsed.hostId ? { hostId: parsed.hostId } : {}) });
        return;
      }
      if (parsed.view === "app") {
        // EPIC-P115: die App-Seite ist eine Ansicht für sich; am PC macht useRouteTile die Karte dafür.
        setRoute({ view: "app", appId: parsed.appId });
        return;
      }
      // Chat-Fassade WP2: die Chat-Fläche ist eine eigene Ansicht — sie wird nicht auf die
      // Übersicht heruntergebrochen.
      if (parsed.view === "chat") {
        setRoute({ view: "chat", ...(parsed.sessionId ? { sessionId: parsed.sessionId } : {}), ...(parsed.seq !== undefined ? { seq: parsed.seq } : {}) });
        return;
      }
      if (parsed.view !== "tail") {
        setRoute({ view: "list", page: parsed.page, ...(parsed.vaultFile ? { vaultFile: parsed.vaultFile } : {}), ...(parsed.vaultTab ? { vaultTab: parsed.vaultTab } : {}), ...(parsed.statTab ? { statTab: parsed.statTab } : {}) });
        return;
      }
      // BUG-0489: Die Antwort gehört zu der Adresse, für die sie angefragt wurde. Wer sie
      // währenddessen verlässt (Zurück-Taste, Link), behält die neuere Ansicht — ein langsamer
      // Hub zog sonst nach dem Zurück noch in die Session zurück, bei stehender Adresse der Übersicht.
      const angefragt = location.hash || "#/";
      hostApi(parsed.hostId)
        .session(parsed.sessionId)
        .then((session) => {
          if ((location.hash || "#/") !== angefragt) return;
          setRoute({ view: "tail", session, ...(parsed.code ? { code: parsed.code } : {}), ...(parsed.tab ? { tab: parsed.tab } : {}), ...(parsed.file ? { file: parsed.file } : {}), ...(parsed.seq !== undefined ? { seq: parsed.seq } : {}), ...(parsed.browser ? { browser: true as const } : {}) });
        })
        .catch((err: unknown) => {
          if ((location.hash || "#/") !== angefragt) return;
          // BUG-0426: kein stummer Wechsel — die Übersicht sagt, warum die Adresse nicht öffnete.
          setRoute({ view: "list", page: "dashboard", missing: { sessionId: parsed.sessionId, reason: sessionLoadFailure(err) } });
        });
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => {
      window.removeEventListener("hashchange", openFromHash);
      window.removeEventListener("popstate", onPop);
    };
  }, [ready]);
  // Route-Referenz für den hashchange-Handler aktuell halten (siehe oben).
  useEffect(() => {
    routeRef.current = route.view === "list" ? { view: "list", page: route.page } : route.view === "app" ? { view: "app", appId: route.appId } : route.view === "chat" ? { view: "chat" } : { view: "tail", sessionId: route.session.id };
  }, [route]);

  return { route, setRoute, attachmentView, letzterHash };
}
