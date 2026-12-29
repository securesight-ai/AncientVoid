import { remoteHost } from "../../../shared/session/host.ts";

import { type SessionDiffResult } from "../domain/diff-dto.ts";

import { useEffect, useState } from "preact/hooks";

import type { SessionTab } from "../domain/session-tab.ts";
import { tabForLevel } from "../domain/chat-level.ts";
import { useChatLevel } from "./use-chat-level.ts";

import { SHORT_VIEWPORT_PX, READING_TABS } from "./tail-constants.ts";
import { tastaturLaeuft } from "../../../shared/session/tastatur-schutz.ts";

import type { TileContext } from "./tile-context.ts";
import type { SessionAwareApi } from "./ports.ts";
import { useSessionFrame } from "./frame-context.ts";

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
  status: string;
  activeRef: { current: boolean };
  setUsage: (u: import("../domain/hub-dto.ts").AdapterUsage | null) => void;
}) {
  const sessionFrame = useSessionFrame();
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
    status,
    activeRef,
    setUsage,
  } = opts;

  const [runOpen, setRunOpenState] = useState(() => sessionFrame.device.loadRunOpen());
  const setRunOpen = (next: boolean | ((open: boolean) => boolean)): void =>
    setRunOpenState((open) => {
      const value = typeof next === "function" ? next(open) : next;
      sessionFrame.device.saveRunOpen(value);
      return value;
    });
  const [headFolded, setHeadFoldedState] = useState(() => !tile && sessionFrame.device.loadHeadFolded());
  const toggleHead = (): void =>
    setHeadFoldedState((folded) => {
      sessionFrame.device.saveHeadFolded(!folded);
      return !folded;
    });
  const [controlsHidden, setControlsHidden] = useState(() => {
    if (tile) return tile.compact && !tastaturLaeuft();
    return sessionFrame.device.loadControlsHidden() ?? (window.innerHeight < SHORT_VIEWPORT_PX && !tastaturLaeuft());
  });
  // BUG-0445: Fahrt die Bildschirmtastatur auf, schrumpft der Layout-Viewport
  // (viewport-Meta `interactive-widget=resizes-content`, ADR-0087) — am Innendisplay
  // eines aufgeklappten Fold von 827 auf 458 px, also unter SHORT_VIEWPORT_PX. Dadurch
  // wurde die Steuerung als gefaltet bewertet, das Chatfeld verschwand unter dem
  // Finger, Chrome entzieht den Fokus und die Tastatur faellt sofort wieder zu.
  // Solange hier ein Eingabefeld den Fokus hat oder ihn vor kurzem hatte, bleibt die
  // Steuerung offen — das Falten per ▴ bleibt sonst unverändert wie bisher. Der
  // Zeitstempel selbst wird global gesetzt (installiereTastaturSchutz in app/main.tsx),
  // nicht hier: ein zweiter Tipp auf ein schon fokussiertes Feld feuert kein `focusin`.
  const compactTile = tile?.compact;
  useEffect(() => {
    if (compactTile === undefined) return;
    if (compactTile && tastaturLaeuft()) return;
    setControlsHidden(compactTile);
  }, [compactTile]);

  const level = useChatLevel();
  const [tab, setActiveTab] = useState<SessionTab>(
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
                : "chat"),
  );
  const activeTab = tabForLevel(tab, level.chatLevel);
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
    const off = sessionFrame.shell.registerShortcut("sessiontabs.more-close", (e) => {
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
      sessionFrame.openContent({
        sessionId,
        ...(remoteHost(hostId) ? { hostId: remoteHost(hostId)! } : {}),
        content: { kind: "session", tab },
      })
    )
      return;
    setActiveTab(tab);
  };

  useEffect(() => {
    const jump = () => {
      try {
        const pending = sessionFrame.device.readSourceView();
        if (
          pending?.hash !== sessionFrame.sessionHash(sessionId, remoteHost(hostId)) ||
          pending.view !== "forge"
        )
          return;
        if (tile && !activeRef.current) return;
        sessionFrame.device.clearSourceView();
        selectTab("forge");
      } catch {
        sessionFrame.device.clearSourceView();
      }
    };
    jump();
    return sessionFrame.shell.subscribeSourceJump(jump);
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
      const pending = sessionFrame.device.readPendingCodeSearch();
      if (pending?.sessionId === sessionId && (!tile || activeRef.current))
        selectTab("code");
    };
    check();
    return sessionFrame.codeSearch.subscribe(check);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const inTurn = status === "working" || status === "waiting_approval";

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
      if (!tile) sessionFrame.device.saveControlsHidden(!hidden);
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
    headFolded,
    toggleHead,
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
    ...level,
    controlsFolded,
    toggleControls,
    readingTab,
    showChatTab: () => selectTab("chat"),
    /** „im Verlauf ansehen“: dieselbe Fläche in der Stufe „Alles“. */
    showVerlaufTab: () => {
      level.setChatLevel("all");
      setActiveTab("chat");
    },
    showBerichtTab: () => selectTab("bericht"),
    showDiffTab: () => selectTab("diff"),
    showSucheTab: () => selectTab("suche"),
    showCodeTab: () => selectTab("code"),
    showUmgebungTab: () => selectTab("umgebung"),
  };
}
