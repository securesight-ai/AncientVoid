import { sessionHash, openWorkspaceContent, sessionDevice } from "./frame.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import { type SessionDiffResult } from "../domain/diff-dto.ts";
import { registerShortcut, subscribeSourceJump } from "./shell-kit.ts";
import { useEffect, useState } from "preact/hooks";

import { subscribeCodeSearch } from "./code-search-request.ts";
import type { SessionTab } from "../domain/session-tab.ts";
import { type FilterPreset } from "../domain/event-filter.ts";
import { SHORT_VIEWPORT_PX, READING_TABS } from "./tail-constants.ts";
import type { TileContext } from "./tile-context.ts";
import type { SessionAwareApi } from "./ports.ts";

type Api = SessionAwareApi;

export function useSessionPanes(opts: {
  api: Api;
  sessionId: string;
  adapter: string;
  hostId?: string | null;
  tile?: TileContext;
  workspaceTab?: SessionTab;
  initialCode?: { path: string; line: number | null };
  initialTab?: "graph" | "git" | "datei" | "forge";
  initialFile?: string | null;
  lastVerlaufFilterRef: { current: Exclude<FilterPreset, "lesen"> };
  setFilter: (f: FilterPreset) => void;
  status: string;
  activeRef: { current: boolean };
  setUsage: (u: import("../domain/hub-dto.ts").AdapterUsage | null) => void;
}) {
  const {
    api,
    sessionId,
    adapter,
    hostId,
    tile,
    workspaceTab,
    initialCode,
    initialTab,
    initialFile,
    lastVerlaufFilterRef,
    setFilter,
    status,
    activeRef,
    setUsage,
  } = opts;

  const [runOpen, setRunOpen] = useState(false);
  const [controlsHidden, setControlsHidden] = useState(() => {
    if (tile) return tile.compact;
    return sessionDevice().loadControlsHidden() ?? window.innerHeight < SHORT_VIEWPORT_PX;
  });
  const compactTile = tile?.compact;
  useEffect(() => {
    if (compactTile !== undefined) setControlsHidden(compactTile);
  }, [compactTile]);

  const [activeTab, setActiveTab] = useState<SessionTab>(
    () =>
      workspaceTab ??
      tile?.only ??
      (initialCode
        ? "code"
        : initialTab === "graph"
          ? "graph"
          : initialTab === "git"
            ? "git"
            : initialTab === "forge"
              ? "forge"
              : initialFile
                ? "datei"
                : sessionDevice().loadFilter() === "lesen"
                  ? "chat"
                  : "verlauf"),
  );
  const [foldLatest, setFoldLatest] = useState(false);
  const [graphFull, setGraphFull] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [openFile, setOpenFile] = useState<string | null>(initialFile ?? null);
  const [openFileRendered, setOpenFileRendered] = useState(false);
  const [openedInReadingTab, setOpenedInReadingTab] = useState(false);
  const [loadedDiff, setLoadedDiff] = useState<{
    sessionId: string;
    value: SessionDiffResult;
  } | null>(null);
  const [diffErrorId, setDiffErrorId] = useState<string | null>(null);
  const [hashTick, setHashTick] = useState(0);

  useEffect(() => setOpenedInReadingTab(false), [activeTab]);

  useEffect(() => {
    if (!moreOpen) return;
    const off = registerShortcut("sessiontabs.more-close", (e) => {
      e.preventDefault();
      setMoreOpen(false);
    });
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.(".subtabs-more-wrap"))
        setMoreOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    return () => {
      off();
      window.removeEventListener("pointerdown", onDown);
    };
  }, [moreOpen]);

  const selectTab = (tab: SessionTab) => {
    if (
      openWorkspaceContent({
        sessionId,
        ...(remoteHost(hostId) ? { hostId: remoteHost(hostId)! } : {}),
        content: { kind: "session", tab },
      })
    )
      return;
    setActiveTab(tab);
    if (tab === "chat") setFilter("lesen");
    if (tab === "verlauf") setFilter(lastVerlaufFilterRef.current);
  };

  useEffect(() => {
    const jump = () => {
      try {
        const pending = sessionDevice().readSourceView();
        if (
          pending?.hash !== sessionHash(sessionId, remoteHost(hostId)) ||
          pending.view !== "forge"
        )
          return;
        if (tile && !activeRef.current) return;
        sessionDevice().clearSourceView();
        selectTab("forge");
      } catch {
        sessionDevice().clearSourceView();
      }
    };
    jump();
    return subscribeSourceJump(jump);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, hostId]);

  useEffect(() => {
    if (workspaceTab) setActiveTab(workspaceTab);
  }, [workspaceTab, initialFile, initialCode?.path, initialCode?.line]);
  useEffect(() => {
    if (initialFile != null) setOpenFile(initialFile);
  }, [initialFile]);

  useEffect(() => {
    const check = () => {
      const pending = sessionDevice().readPendingCodeSearch();
      if (pending?.sessionId === sessionId && (!tile || activeRef.current))
        selectTab("code");
    };
    check();
    return subscribeCodeSearch(check);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const inTurn = status === "working" || status === "waiting_approval";
  useEffect(() => {
    if (!inTurn) setRunOpen(false);
  }, [inTurn]);

  const turnRunning = status === "working" || status === "starting";
  useEffect(() => {
    if (activeTab !== "bericht" && activeTab !== "diff" && turnRunning) return;
    let alive = true;
    api
      .sessionDiff(sessionId)
      .then((d) => {
        if (!alive) return;
        setLoadedDiff({ sessionId, value: d });
        setDiffErrorId(null);
      })
      .catch(() => alive && setDiffErrorId(sessionId));
    api
      .adapterUsage(adapter)
      .then((u) => alive && setUsage(u))
      .catch(() => alive && setUsage(null));
    return () => {
      alive = false;
    };
  }, [activeTab, sessionId, adapter, turnRunning, api, setUsage]);

  const readingTab = tile !== undefined && READING_TABS.has(activeTab);
  const controlsFolded = readingTab ? !openedInReadingTab : controlsHidden;

  const toggleControls = () => {
    if (readingTab) {
      setOpenedInReadingTab((v) => !v);
      return;
    }
    setControlsHidden((hidden) => {
      if (!tile) sessionDevice().saveControlsHidden(!hidden);
      return !hidden;
    });
  };

  const diff = loadedDiff?.sessionId === sessionId ? loadedDiff.value : null;

  return {
    activeTab,
    setActiveTab,
    selectTab,
    graphFull,
    setGraphFull,
    moreOpen,
    setMoreOpen,
    runOpen,
    setRunOpen,
    openFile,
    setOpenFile,
    openFileRendered,
    setOpenFileRendered,
    openedInReadingTab,
    loadedDiff,
    setLoadedDiff,
    diffErrorId,
    setDiffErrorId,
    diff,
    hashTick,
    setHashTick,
    controlsHidden,
    foldLatest, setFoldLatest,
    controlsFolded,
    toggleControls,
    readingTab,
    showChatTab: () => selectTab("chat"),
    showVerlaufTab: () => selectTab("verlauf"),
    showBerichtTab: () => selectTab("bericht"),
    showDiffTab: () => selectTab("diff"),
    showSucheTab: () => selectTab("suche"),
    showCodeTab: () => selectTab("code"),
    showUmgebungTab: () => selectTab("umgebung"),
  };
}
