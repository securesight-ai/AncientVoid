import { remoteHost } from "../../../shared/session/host.ts";

import { type SessionRecord } from "../domain/session-dto.ts";

import { type NormalizedEvent } from "../../../shared/session/ws.ts";

import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import type { RefObject } from "preact";

import {
  lastUserPrompt,
  useRecoveredPrompt,
} from "./last-prompt.ts";

import { useChatEvents } from "./event-blobs.ts";

import { showActorSuffix } from "../domain/actor-display.ts";

import { chatItemsForTab } from "./chat-items.ts";

import { type FilterPreset, FILTERS, toolIdOf } from "../domain/event-filter.ts";

import { levelOf } from "../domain/chat-level.ts";
import type { LiveText } from "../domain/live-frames.ts";
import { BACKGROUND_ROWS } from "./tail-constants.ts";

import { escapeForRegExp } from "./escape-for-regexp.ts";

import { openTailConnection } from "./tail-connection.ts";

import { useTailScrollJump } from "./useTailScrollJump.ts";

import type { TileContext } from "./tile-context.ts";
import type { SessionTab } from "../domain/session-tab.ts";
import type { OwnTurnChoice } from "../domain/turns.ts";
import type { SessionAwareApi, TailCache } from "./ports.ts";
import { useSessionFrame } from "./frame-context.ts";
import { seenKey } from "./../domain/seen-key.ts";

export function useTailEvents(opts: {
  api: SessionAwareApi;
  tailCache: TailCache;
  session: SessionRecord;
  tile?: TileContext;
  activeTab: SessionTab;
  setActiveTab: (t: SessionTab) => void;
  filter: FilterPreset;
  showPreset: (preset: FilterPreset) => void;
  hashTick: number;
  setHashTick: (fn: (n: number) => number) => void;
  menuRef: RefObject<HTMLDetailsElement | null>;
  wsStatusRef: { current: { status: string; at: number } | null };
  initialSeq?: number;
  seqAt?: number;
}) {
  const sessionFrame = useSessionFrame();
  const { api, tailCache, session, tile, activeTab, setActiveTab, filter, showPreset, hashTick, setHashTick, menuRef, wsStatusRef, initialSeq, seqAt } = opts;

  const [events, setEvents] = useState<NormalizedEvent[]>([]);
  /** ADR-0083: Teiltexte des Adapters, bis der dauerhafte Block eintrifft. Kein
   * Nacherzählen: was hier steht, ist wirklich schon uebertragen worden. */
  const [liveText, setLiveText] = useState<LiveText>({ assistant: "", thinking: "" });
  const hostKey = remoteHost(session.hostId) ?? "local";
  const [cached] = useState(() => tailCache.load(hostKey, session.id));
  const [online, setOnline] = useState(() => navigator.onLine);
  const [conn, setConn] = useState<
    "connecting" | "live" | "reconnecting" | "closed"
  >("connecting");
  const [status, setStatus] = useState(session.status);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [olderNote, setOlderNote] = useState<
    "mehr" /* i18n-ignore: Daten-Key */ | "laden" | "ende" | "fehler"
  >("mehr" /* i18n-ignore: Daten-Key */);
  const [jumpTick, setJumpTick] = useState(0);
  const [tailMaxHeight, setTailMaxHeight] = useState<number | null>(null);
  /** Fundstelle, die zu sehen sein muss: der Chat klappt ihre Arbeit und ihre Nachricht auf. */
  const [reveal, setReveal] = useState<{ seq: number; tick: number } | null>(null);
  // ADR-0104: Prompt-Verlauf dieses Geräts je Sitzung. Der Ring lebt im lokalen
  // Speicher; der Zähler sagt dem Composer nur „lies ihn neu“.
  const [promptVerlaufTick, setPromptVerlaufTick] = useState(0);
  const verlaufNachgezogen = useRef<string | null>(null);
  // EPIC-P117 (ADR-0155 §2): die Einmalwahl dieses Geräts, deren Echo im Strom noch aussteht —
  // Gerätezustand wie der Entwurf; der Strom allein weiß nichts von einer Wahl, die der Hub nicht kannte.
  const [ownTurnChoice, setOwnTurnChoice] = useState<OwnTurnChoice | null>(null);
  /** Der letzte bekannte Seq — gelesen, bevor eine Nachricht abgeht (die Wahl gilt für den Prompt danach). */
  const lastSeqRef = useRef(0);
  lastSeqRef.current = events.at(-1)?.seq ?? 0;

  const tailRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const userInputAt = useRef(0);
  const touchY = useRef<number | null>(null);
  const awayRef = useRef(false);
  const floorSeqRef = useRef(0);
  const jumpHoldRef = useRef<number | null>(null);
  const anchorRef = useRef<{ seq: number; floor: number; offset: number } | null>(null);
  const loadingOlderRef = useRef(false);
  const jumpSeqRef = useRef<number | null>(null);
  const jumpIsHitRef = useRef(false);
  const openTurnsRef = useRef(new Set<string>());
  const liveLensRef = useRef({ assistant: 0, thinking: 0 });
  const connRef = useRef(null as import("../../../shared/session/ws.ts").TailConnection | null);
  const pendingRef = useRef<NormalizedEvent[]>([]);
  /** BUG-0471: der Strom vor dem nächsten Stapel — der Stoß des Stroms entscheidet damit, welcher Assistant-Block eine Nachricht beginnt. */
  const stromRef = useRef<NormalizedEvent[]>([]);
  stromRef.current = events;
  const flushRef = useRef<number | null>(null);
  const activeRef = useRef(tile?.active ?? true);
  activeRef.current = tile?.active ?? true;
  const seenAt = useRef(sessionFrame.device.getSeen(seenKey(session.hostId ?? "", session.id)));
  const jumpedSeqRef = useRef<number | string | null>(null);
  const jumpHoldUntilRef = useRef(0);
  const pendingSeqRef = useRef<number | null>(
    (() => {
      if (initialSeq != null) return initialSeq;
      const anchor = new RegExp(
        `sessions/${escapeForRegExp(session.id)}(?:/[^/]+)*/seq/(\d+)$`,
      );
      const m = anchor.exec(location.hash);
      return m ? Number(m[1]) : null;
    })(),
  );

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  const tailEvents = events.length === 0 && cached ? cached.events : events;
  const recoveredPrompt = useRecoveredPrompt(tailEvents, api, session.id);
  const shownEvents = useMemo(
    () =>
      recoveredPrompt.prompt
        ? [recoveredPrompt.prompt, ...tailEvents]
        : tailEvents,
    [tailEvents, recoveredPrompt.prompt],
  );
  useEffect(() => {
    const t = setTimeout(() => tailCache.save(hostKey, session.id, shownEvents), 1000);
    return () => clearTimeout(t);
  }, [shownEvents, hostKey, session.id]);
  useEffect(() => {
    const last = events.at(-1)?.seq;
    if (last === undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(() => sessionFrame.device.markSeen(seenKey(session.hostId ?? "", session.id), last), 1500);
    };
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [events, session.hostId, session.id]);
  const fromCache = events.length === 0 && cached !== null;

  useEffect(() => {
    if (events.length === 0) return;
    if (sessionFrame.composer.leseVerlauf(session.id).length > 0) return;
    if (sessionFrame.composer.verlaufAuffrischen(session.id, events).length > 0) {
      setPromptVerlaufTick((n) => n + 1);
      return;
    }
    const letzteSeq = events[events.length - 1]?.seq ?? 0;
    if (letzteSeq <= 0 || verlaufNachgezogen.current === session.id) return;
    verlaufNachgezogen.current = session.id;
    void (async () => {
      try {
        for (let seite = 0; seite < 3; seite++) {
          const von = Math.max(0, letzteSeq - 2000 * (seite + 1));
          const ereignisse = await api.events(session.id, von, 2000);
          if (sessionFrame.composer.verlaufAuffrischen(session.id, ereignisse).length > 0) {
            setPromptVerlaufTick((n) => n + 1);
            return;
          }
          if (von === 0) break;
        }
      } catch {
        /* Der Ring bleibt leer; Wiedervorholung ist Komfort, keine Kernfunktion. */
      }
    })();
  }, [session.id, events.length, api, events]);

  useEffect(() => {
    return openTailConnection({
      token: sessionFrame.tailToken(),
      frame: sessionFrame,
      sessionId: session.id,
      hostId: session.hostId,
      refs: {
        pendingRef,
        stromRef,
        flushRef,
        activeRef,
        floorSeqRef,
        wsStatusRef,
        jumpSeqRef,
        jumpIsHitRef,
        jumpHoldUntilRef,
        liveLensRef,
        openTurnsRef,
        awayRef,
        stickRef,
        connRef,
      },
      setEvents,
      setStatus,
      setLiveText,
      setConn,
    });
  }, [session.id, session.hostId]);

  const live = status === "working" || status === "starting";
  const chatLevel = levelOf(filter);
  const chat = useChatEvents(shownEvents, api, chatLevel !== "overview");
  const backgroundTile = tile !== undefined && !tile.active;
  const filtered = useMemo(() => {
    const preset = FILTERS.find((f) => f.id === filter)!;
    return shownEvents.filter(preset.keep);
  }, [shownEvents, filter]);
  const visible = useMemo(
    () =>
      backgroundTile && filtered.length > BACKGROUND_ROWS
        ? filtered.slice(-BACKGROUND_ROWS)
        : filtered,
    [filtered, backgroundTile],
  );
  const hiddenOlder = filtered.length - visible.length;
  const chatMultiActor = useMemo(
    () => showActorSuffix(visible.map((e) => (e.payload as { actor?: string }).actor)),
    [visible],
  );
  const lastPrompt = lastUserPrompt(shownEvents);
  const chatItems = useMemo(
    () => chatItemsForTab(activeTab, chat.events, live, backgroundTile, lastPrompt?.seq, ownTurnChoice, chatLevel),
    [activeTab, chat.events, live, backgroundTile, lastPrompt?.seq, ownTurnChoice, chatLevel],
  );
  const firstNew =
    seenAt.current !== null && seenAt.current > 0
      ? visible.find((e) => e.seq > seenAt.current!)
      : undefined;
  const newCount = firstNew
    ? visible.filter((e) => e.seq >= firstNew.seq).length
    : 0;
  const toolResultByToolId = useMemo(() => {
    const map = new Map<string, NormalizedEvent>();
    for (const e of shownEvents) {
      if (e.type === "tool_result") {
        const id = toolIdOf(e);
        if (id) map.set(id, e);
      }
    }
    return map;
  }, [shownEvents]);

  const toggleExpanded = (seq: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(seq)) next.delete(seq);
      else next.add(seq);
      return next;
    });
  };

  const scrollJump = useTailScrollJump({
    api,
    sessionId: session.id,
    hostId: session.hostId,
    events,
    setEvents,
    activeTab,
    setActiveTab,
    liveText,
    filter,
    showPreset,
    setReveal,
    live,
    chatEvents: chat.events,
    jumpTick,
    setJumpTick,
    initialSeq,
    seqAt,
    hashTick,
    setHashTick,
    setOlderNote,
    setTailMaxHeight,
    tailRef,
    dockRef,
    menuRef,
    stickRef,
    awayRef,
    userInputAt,
    floorSeqRef,
    jumpHoldRef,
    anchorRef,
    loadingOlderRef,
    jumpSeqRef,
    jumpIsHitRef,
    jumpHoldUntilRef,
    openTurnsRef,
    pendingSeqRef,
    jumpedSeqRef,
    tailMaxHeight,
  });

  return {
    events,
    setEvents,
    reveal,
    expanded,
    toggleExpanded,
    olderNote,
    jumpTick,
    tailMaxHeight,
    promptVerlaufTick,
    setPromptVerlaufTick,
    lastSeqRef,
    ownTurnChoice,
    setOwnTurnChoice,
    liveText,
    status,
    setStatus,
    conn,
    online,
    cached,
    fromCache,
    shownEvents,
    recoveredPrompt,
    visible,
    hiddenOlder,
    chatMultiActor,
    chat,
    chatItems,
    lastPrompt,
    firstNew,
    newCount,
    toolResultByToolId,
    live,
    tailRef,
    dockRef,
    stickRef,
    userInputAt,
    touchY,
    awayRef,
    wsStatusRef,
    activeRef,
    keepPlace: scrollJump.keepPlace,
    loadOlder: scrollJump.loadOlder,
    jumpToSeq: scrollJump.jumpToSeq,
    jumpTo: scrollJump.jumpTo,
  };
}
