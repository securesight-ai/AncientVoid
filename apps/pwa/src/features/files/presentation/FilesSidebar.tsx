import { t } from "../../../shared/i18n/index.ts";
import type { DropPoint } from "../application/frame.ts";
import { useFilesFrame } from "../application/frame-context.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import type { TreeListing } from "@ancientvoid/contracts";
import { remoteHost } from "../../../shared/session/host.ts";
import { Folder } from "./FileTree.tsx";
import { FileViewer } from "./FileViewer.tsx";
import { HistoricalBlobView } from "./HistoricalBlobView.tsx";
import { rootKey, rootTarget, type FilesState } from "../domain/files-model.ts";
import type { SessionSource } from "../domain/source-filter.ts";
import { FilesSourceFilter, FilesSourceSelect, useFileSources } from "./FilesSourcePicker.tsx";
import { Button, Chip, EmptyState } from "../../../shared/ui/index.ts";
import { tFiles } from "../i18n.ts";

export interface FocusedSession {
  id: string;
  label: string;
  hostId?: string | null;
}

const hostOf = (id?: string | null) => remoteHost(id) ?? undefined;

/**
 * EPIC-P46 T46.4 (ADR-0058): rechte Projekt-Sidebar (Desktop) bzw. Drawer (Touch). Root, Branch und Checkout
 * stehen sichtbar oben; die Root ist gepinnt und wechselt nie heimlich mit der Kachel.
 */
export function FilesSidebar({
  state,
  onChange,
  focused,
  sessions,
  projects,
  mobile,
  windowed = false,
}: {
  state: FilesState;
  onChange: (next: FilesState) => void;
  focused: FocusedSession | null;
  sessions: SessionSource[];
  projects: { name: string; path: string; hostId?: string; hostLabel?: string }[];
  mobile: boolean;
  /** BUG-0128: im Dateibaum-Fenster füllt die Seitenleiste die Fläche; ✕ schließt das Fenster. */
  windowed?: boolean;
}) {
  const filesFrame = useFilesFrame();
  const [identity, setIdentity] = useState<TreeListing["identity"] | null>(null);
  const root = state.root;
  const rKey = root ? rootKey(root) : "";
  const tabs = state.tabs.filter((t) => t.rootKey === rKey);
  const activeTab = state.active >= 0 ? state.tabs[state.active] : undefined;
  const viewing = activeTab && activeTab.rootKey === rKey ? activeTab : undefined;
  const [view, setView] = useState<"tree" | "file">(viewing ? "file" : "tree");
  const [lastSelection, setLastSelection] = useState<{ rootKey: string; path: string } | null>(null);
  const treePath = viewing?.path ?? (lastSelection?.rootKey === rKey ? lastSelection.path : null);
  const [reveal, setReveal] = useState(0);
  const widthRef = useRef(state.width);
  widthRef.current = state.width;
  const { allRoots, roots, query, kind, setQuery, setKind } = useFileSources(sessions, focused, projects, hostOf);
  // ADR-0071: wenn ein Tab von außen gesetzt wurde, Dateiansicht zeigen.
  useEffect(() => {
    if (viewing) setView("file");
  }, [viewing?.path, viewing?.rootKey]);

  const update = (patch: Partial<FilesState>) => {
    const next = { ...state, ...patch };
    filesFrame.state.save(next);
    onChange(next);
  };

  useEffect(() => {
    if (!root) return setIdentity(null);
    let alive = true;
    filesFrame.apiFor(root.hostId).codeTree(rootTarget(root), "", 0, false).then((l) => alive && setIdentity(l.identity)).catch(() => alive && setIdentity(null));
    return () => {
      alive = false;
    };
  }, [rKey]);

  const openFile = (path: string) => {
    if (root && filesFrame.openContent({ sessionId: root.kind === "session" ? root.id : "", ...(root.hostId ? { hostId: root.hostId } : {}), content: { kind: "file", target: rootTarget(root), path } })) {
      setLastSelection({ rootKey: rKey, path });
      return;
    }
    const existing = state.tabs.findIndex((t) => t.rootKey === rKey && t.path === path && !t.sha);
    if (existing >= 0) update({ active: existing });
    else update({ tabs: [...state.tabs, { rootKey: rKey, path }], active: state.tabs.length });
    setView("file");
  };
  const closeTab = (index: number) => {
    if (index === state.active && viewing) setLastSelection({ rootKey: rKey, path: viewing.path });
    const tabsNext = state.tabs.filter((_, i) => i !== index);
    const next = index === state.active
      ? tabsNext.slice(0, index).reverse().find((tab) => tab.rootKey === rKey) ?? tabsNext.find((tab) => tab.rootKey === rKey)
      : activeTab;
    update({ tabs: tabsNext, active: next ? tabsNext.indexOf(next) : -1 });
  };

  // BUG-0128: Herauslösen bündelt Baum und alle offenen Dateien in genau einem Fenster (nie Einzeldateien).
  const [dragOut, setDragOut] = useState(false);
  const [popoutBlocked, setPopoutBlocked] = useState(false);
  const detachTree = async (drop?: DropPoint) => {
    const result = await filesFrame.openPopout({ kind: "filetree" }, drop);
    if (result === "blocked") setPopoutBlocked(true);
    else {
      setPopoutBlocked(false);
      update({ open: false }); // verschoben: die Seitenleiste lebt jetzt im Fenster
    }
  };
  // EPIC-P34 T34.11-Muster: am Griff (oder am Datei-Tab) aus dem Fenster ziehen; der Zeiger bleibt erfasst.
  const startGrip = (e: PointerEvent) => {
    if (!filesFrame.canDetach() || e.button !== 0) return;
    const grip = e.currentTarget as HTMLElement;
    grip.setPointerCapture(e.pointerId);
    const outside = (ev: PointerEvent) => filesFrame.pointerOutside(ev.clientX, ev.clientY, { width: window.innerWidth, height: window.innerHeight });
    const move = (ev: PointerEvent) => setDragOut(outside(ev));
    const end = (ev: PointerEvent, drop: boolean) => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", cancel);
      setDragOut(false);
      if (drop && outside(ev)) void detachTree({ left: ev.screenX, top: ev.screenY });
    };
    const up = (ev: PointerEvent) => end(ev, true);
    const cancel = (ev: PointerEvent) => end(ev, false);
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", cancel);
  };

  const startResize = (ev: PointerEvent) => {
    ev.preventDefault();
    const startX = ev.clientX;
    const startW = widthRef.current;
    const move = (e: PointerEvent) => update({ width: Math.min(Math.max(startW + (startX - e.clientX), 280), 1100) });
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  if (!state.open) return null;
  const showFile = view === "file" && viewing;
  return (
    <aside
      class={`files-sidebar${mobile ? " drawer" : ""}${dragOut ? " drag-out" : ""}`}
      style={mobile ? undefined : { width: windowed ? "100%" : `${state.width}px` }}
      aria-label={t("session.file_tree")}
      data-testid="files-sidebar"
    >
      {!mobile && !windowed && <div class="files-resize" role="separator" aria-orientation="vertical" aria-label={tFiles("files.resize_width")} onPointerDown={startResize as never} />}
      <header class="files-head">
        {!windowed && filesFrame.canDetach() && (
          <span class={`files-grip${dragOut ? " dragging" : ""}`} aria-hidden="true" title={tFiles("files.drag_out_tree")} onPointerDown={startGrip}>
            ⠿{dragOut ? " Loslassen bündelt Baum und Dateien in einem Fenster" : ""}
          </span>
        )}
        <FilesSourceSelect
          selectedKey={rKey}
          selected={root}
          allRoots={allRoots}
          roots={roots}
          onSelect={(next) => {
            update({ root: next });
            setView("tree");
          }}
        />
        {!windowed && filesFrame.canDetach() && (
          <button
            type="button"
            class="files-detach"
            aria-label={tFiles("files.tree_open_own")}
            title={tFiles("files.tree_open_move")}
            onClick={() => void detachTree()}
          >
            ⧉
          </button>
        )}
        <Button aria-label={tFiles("files.close_files")} onClick={() => (windowed ? window.close() : update({ open: false }))}>✕</Button>
      </header>
      <FilesSourceFilter query={query} kind={kind} onQuery={setQuery} onKind={setKind} />
      {popoutBlocked && (
        <div class="files-error" role="alert">
          {t("app.popup_blocked")}
        </div>
      )}
      {identity && (
        <div class="files-identity dim" title={identity.root} data-tip={identity.root} data-testid="files-identity">
          {identity.kind === "session" ? "Worktree der Session" : "Projektordner"} · {filesFrame.projectTail(identity.root, 2)}
          {identity.branch ? ` · ${identity.branch}` : ""}
        </div>
      )}
      {!root && <EmptyState text={tFiles("files.choose_session_project")} />}
      {root && (
        <>
          <div class="files-tabs" role="tablist">
            <Chip role="tab" aria-selected={!showFile}  onClick={() => { setView("tree"); setReveal((n) => n + 1); }} active={!showFile}>{tFiles("files.tree")}</Chip>
            {tabs.map((tab) => {
              const index = state.tabs.indexOf(tab);
              return (
                <span key={tab.path} class="files-tab">
                  <Chip
                    role="tab"
                    aria-selected={Boolean(showFile) && state.active === index}
                    title={tab.sha ? `${tab.path} @ ${tab.sha.slice(0, 7)}` : tab.path}
                    onClick={() => { update({ active: index }); setView("file"); }}
                    onPointerDown={startGrip}
                    active={Boolean(showFile) && state.active === index}
                  >
                    {tab.path.split("/").pop()}
                    {tab.sha ? ` @${tab.sha.slice(0, 7)}` : ""}
                  </Chip>
                  {!windowed && filesFrame.canDetach() && (
                    <button
                      type="button"
                      class="files-tab-popout"
                      aria-label={`${tab.path} herauslösen: ein Fenster mit Baum und allen offenen Dateien`}
                      title={tFiles("files.detach_tree")}
                      onClick={() => void detachTree()}
                    >
                      ⧉
                    </button>
                  )}
                  <button type="button" class="files-tab-close" aria-label={`${tab.path} schließen`} onClick={() => closeTab(index)}>×</button>
                </span>
              );
            })}
            {!showFile && (
              <label class="dim files-ignored">
                <input type="checkbox" checked={state.showIgnored} onChange={(e) => update({ showIgnored: (e.target as HTMLInputElement).checked })} /> {tFiles("files.ignored")}
              </label>
            )}
          </div>
          <div class="files-body">
            {showFile && viewing?.sha ? (
              <HistoricalBlobView key={`${viewing.rootKey}:${viewing.path}:${viewing.sha}`} hostId={root.hostId ?? null} target={rootTarget(root)} path={viewing.path} sha={viewing.sha} />
            ) : showFile && viewing ? (
              <FileViewer key={`${viewing.rootKey}:${viewing.path}`} hostId={root.hostId ?? null} sessionId={root.kind === "session" ? root.id : null} target={rootTarget(root)} path={viewing.path} />
            ) : (
              <Folder key={`${rKey}:${state.showIgnored}:${reveal}`} hostId={root.hostId ?? null} target={rootTarget(root)} path="" depth={0} showIgnored={state.showIgnored} onOpenFile={openFile} activePath={treePath} />
            )}
          </div>
        </>
      )}
    </aside>
  );
}
