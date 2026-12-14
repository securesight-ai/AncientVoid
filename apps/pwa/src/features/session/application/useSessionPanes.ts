import { sessionHash, openWorkspaceContent } from "../frame.ts";
import {
  registerShortcut,
  remoteHost,
  subscribeSourceJump,
  type SessionDiffResult,
} from "../session-deps.ts";
import { useEffect, useState } from "preact/hooks";

import { subscribeCodeSearch } from "./code-search-request.ts";
import type { SessionTab } from "../domain/session-tab.ts";
import { loadFilter } from "../event-filter.ts";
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
  setUsage: (u: import("../session-deps.ts").AdapterUsage | null) => void;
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
    const stored = localStorage.getItem("ancientvoid.controlsHidden");
    return stored === null
      ? window.innerHeight < SHORT_VIEWPORT_PX
      : stored === "1";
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
                : loadFilter() === "lesen"
                  ? "chat"
                  : "verlauf"),
  );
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
        const pending = JSON.parse(
          sessionStorage.getItem("ancientvoid.source-view") ?? "null",
        ) as { hash?: string; view?: string } | null;
        if (
          pending?.hash !== sessionHash(sessionId, remoteHost(hostId)) ||
          pending.view !== "forge"
        )
          return;
        if (tile && !activeRef.current) return;
        sessionStorage.removeItem("ancientvoid.source-view");
        selectTab("forge");
      } catch {
        sessionStorage.removeItem("ancientvoid.source-view");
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
      const pending = JSON.parse(
        sessionStorage.getItem("ancientvoid.pendingCodeSearch") ?? "null",
      ) as { sessionId?: string } | null;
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
      if (!tile)
        localStorage.setItem("ancientvoid.controlsHidden", hidden ? "0" : "1");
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
