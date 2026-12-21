import { useEffect, useState } from "preact/hooks";
import { remoteHost } from "../../../shared/session/host.ts";
import { useFilesFrame } from "../application/frame-context.ts";
import { useHubStatus } from "./use-hub-status.ts";
import { FilesSidebar, type FocusedSession } from "./FilesSidebar.tsx";
import { rootKey, type FilesState } from "../domain/files-model.ts";

/**
 * EPIC-P46 T46.4: Einstieg der rechten Sidebar. Desktop: dritte Spalte (Strg+Umschalt+E), Touch: Drawer;
 * geöffnet über den Reiter „Dateien“ bzw. am Handy den Dock-Knopf „Dateibaum“ (EPIC-P43). Der Zustand (Breite, Root, Tabs) ist gerätelokal; die Root folgt der fokussierten Kachel
 * nur, wenn noch keine gewählt ist — danach bleibt sie sichtbar gepinnt.
 * BUG-0128: `windowed` — die Seitenleiste füllt als Dateibaum-Fenster die ganze Fläche; ✕ schließt das Fenster,
 * der Tastatur-Toggle bleibt dem Hauptfenster vorbehalten.
 */
export function FilesLayer({ wide, focusedSessionId, windowed = false }: { wide: boolean; focusedSessionId: string | null; windowed?: boolean }) {
  const filesFrame = useFilesFrame();
  const { state: store, apiFor, onFilesLayerOpen, onToggleShortcut, projectName, getHubStatus, openContent: openWorkspaceContent } = filesFrame;
  const [state, setState] = useState<FilesState>(() => (windowed ? { ...store.load(), open: true } : store.load()));
  const hubStatus = useHubStatus();
  const reachableHosts = hubStatus.hosts.filter((h) => remoteHost(h.hostId) && h.state === "reachable").map((h) => `${h.hostId}:${h.label ?? ""}`).join(",");
  const [projects, setProjects] = useState<{ name: string; path: string; hostId?: string; hostLabel?: string }[]>([]);

  // EPIC-P51 T51.5: Strg+Umschalt+E über die Shortcut-Registry statt eigenem Listener.
  useEffect(() => {
    if (windowed) return;
    const off = onToggleShortcut((e) => {
      e.preventDefault();
      setState((s) => {
        const next = { ...s, open: !s.open };
        store.save(next);
        return next;
      });
    });
    return off;
  }, [windowed]);

  // EPIC-P43: geöffnet wird aus dem Reiter „Dateien“ oder am Handy über den Dock-Knopf „Dateibaum“ (keine Randlasche mehr).
  useEffect(
    () =>
      onFilesLayerOpen(() =>
        setState((s) => {
          const next = { ...s, open: true };
          store.save(next);
          return next;
        }),
      ),
    [],
  );

  // EPIC-P47 T47.2: Karte der Projekt-Ansicht pins diesen Root und öffnet die Sidebar.
  useEffect(
    () =>
      filesFrame.openRequests.subscribeOpenRoot((detail) => {
        if (detail.kind !== "project") return;
        setState((s) => {
          const next = { ...s, open: true, root: { kind: "project" as const, path: detail.path, label: detail.label } };
          store.save(next);
          return next;
        });
      }),
    [],
  );

  // ADR-0071 / BUG-0191: Git-Graph Datei-Klick → Session-Root + Datei (optional @ sha).
  useEffect(
    () =>
      filesFrame.openRequests.subscribeOpenPath((detail) => {
        if (!detail.sessionId || !detail.path) return;
        if (openWorkspaceContent({ sessionId: detail.sessionId, ...(detail.hostId ? { hostId: detail.hostId } : {}), content: { kind: "file", target: `session=${encodeURIComponent(detail.sessionId)}`, path: detail.path, ...(detail.sha ? { sha: detail.sha } : {}) } })) return;
        const session = getHubStatus().sessions.find((s) => s.id === detail.sessionId);
        const label = session?.title ?? (session ? projectName(session.project) : undefined) ?? detail.sessionId.slice(0, 8);
        const host = detail.hostId ?? remoteHost(session?.hostId) ?? null;
        setState((s) => {
          const root = {
            kind: "session" as const,
            id: detail.sessionId,
            label: `Session: ${label}${host ? " (andere Maschine)" : ""}`,
            ...(host ? { hostId: host } : {}),
          };
          const key = rootKey(root);
          const sha = detail.sha || undefined;
          const existing = s.tabs.findIndex((t) => t.rootKey === key && t.path === detail.path && (t.sha ?? undefined) === sha);
          const tabs = existing >= 0 ? s.tabs : [...s.tabs, { rootKey: key, path: detail.path, ...(sha ? { sha } : {}) }];
          const active = existing >= 0 ? existing : tabs.length - 1;
          const next = { ...s, open: true, root, tabs, active };
          store.save(next);
          return next;
        });
      }),
    [],
  );

  useEffect(() => {
    if (!state.open) return;
    let alive = true;
    apiFor(null).projects().then((r) => alive && setProjects((prev) => [...r.projects.map((p) => ({ name: p.name, path: p.path })), ...prev.filter((p) => p.hostId)])).catch(() => undefined);
    // Andere Maschinen der Flotte: Projekte über deren eigene Hub-API, nur erreichbare Hosts.
    for (const h of getHubStatus().hosts) {
      const id = remoteHost(h.hostId);
      if (!id || h.state !== "reachable") continue;
      apiFor(id).projects().then((r) => {
        if (!alive) return;
        const label = h.label ?? id.slice(0, 8);
        setProjects((prev) => [...prev.filter((p) => p.hostId !== id), ...r.projects.map((p) => ({ name: p.name, path: p.path, hostId: id, hostLabel: label }))]);
      }).catch(() => undefined);
    }
    return () => { alive = false; };
  }, [state.open, reachableHosts]);

  const session = focusedSessionId ? getHubStatus().sessions.find((s) => s.id === focusedSessionId) : undefined;
  const focused: FocusedSession | null = session
    ? { id: session.id, label: session.title ?? projectName(session.project) ?? session.id.slice(0, 8), hostId: session.hostId ?? null }
    : null;

  // Erste Nutzung: die fokussierte Session als Quelle vorschlagen — danach nie heimlich wechseln.
  useEffect(() => {
    if (state.open && !state.root && focused && !focused.hostId?.startsWith("remote")) {
      setState((s) => {
        const next: FilesState = { ...s, root: { kind: "session", id: focused.id, label: `Session: ${focused.label}` } };
        store.save(next);
        return next;
      });
    }
  }, [state.open, state.root, focused?.id]);

  return (
    <>
      <FilesSidebar state={state} onChange={setState} focused={focused} sessions={hubStatus.sessions} projects={projects} mobile={!wide} windowed={windowed} />
    </>
  );
}
