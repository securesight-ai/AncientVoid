import { remoteHost } from "../../../shared/session/host.ts";

import { type NormalizedEvent } from "../../../shared/session/ws.ts";

import type { RefObject } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";

import { escapeForRegExp } from "./escape-for-regexp.ts";

import { fitSessionMenu } from "./fit-session-menu.ts";

import { loadOlderEvents } from "./tail-load-older.ts";

import { levelOf, revealAt } from "../domain/chat-level.ts";
import type { FilterPreset } from "../domain/event-filter.ts";
import type { SessionTab } from "../domain/session-tab.ts";
import type { LiveText } from "../domain/live-frames.ts";
import type { SessionAwareApi } from "./ports.ts";
import { useSessionFrame } from "./frame-context.ts";

type Api = SessionAwareApi;
type OlderNote = "mehr" | "laden" | "ende" | "fehler";

/** Scroll, jump-to-seq, hash deep-link, and measure effects for the event tail. */
export function useTailScrollJump(opts: {
  api: Api;
  sessionId: string;
  hostId?: string | null;
  events: NormalizedEvent[];
  setEvents: (fn: (prev: NormalizedEvent[]) => NormalizedEvent[]) => void;
  activeTab: SessionTab;
  setActiveTab: (t: SessionTab) => void;
  liveText: LiveText;
  filter: FilterPreset;
  showPreset: (preset: FilterPreset) => void;
  setReveal: (reveal: { seq: number; tick: number }) => void;
  live: boolean;
  chatEvents: NormalizedEvent[];
  jumpTick: number;
  setJumpTick: (fn: (n: number) => number) => void;
  initialSeq?: number;
  seqAt?: number;
  hashTick: number;
  setHashTick: (fn: (n: number) => number) => void;
  setOlderNote: (n: OlderNote) => void;
  setTailMaxHeight: (n: number | null) => void;
  tailRef: RefObject<HTMLDivElement | null>;
  dockRef: RefObject<HTMLDivElement | null>;
  menuRef: RefObject<HTMLDetailsElement | null>;
  stickRef: { current: boolean };
  awayRef: { current: boolean };
  userInputAt: { current: number };
  floorSeqRef: { current: number };
  jumpHoldRef: { current: number | null };
  anchorRef: {
    current: { seq: number; floor: number; offset: number } | null;
  };
  loadingOlderRef: { current: boolean };
  jumpSeqRef: { current: number | null };
  jumpIsHitRef: { current: boolean };
  jumpHoldUntilRef: { current: number };
  openTurnsRef: { current: Set<string> };
  pendingSeqRef: { current: number | null };
  jumpedSeqRef: { current: number | string | null };
  tailMaxHeight: number | null;
}) {
  const sessionFrame = useSessionFrame();
  const o = opts;

  const resolveSeqNode = (seq: number): HTMLElement | null => {
    const root = o.tailRef.current;
    if (!root) return null;
    const exact = root.querySelector<HTMLElement>(`[data-seq="${seq}"]`);
    if (exact) return exact;
    const nodes = [...root.querySelectorAll<HTMLElement>("[data-seq]")]
      .map((n) => ({ node: n, at: Number(n.getAttribute("data-seq")) }))
      .filter((x) => Number.isFinite(x.at))
      .sort((a, b) => a.at - b.at);
    if (!nodes.length) return null;
    let pick = nodes[0]!;
    for (const x of nodes) {
      if (x.at <= seq) pick = x;
      else break;
    }
    return pick.node;
  };

  /** Der Stand nach dem letzten Zeichnen — `jumpToSeq` wartet zwischendurch auf Seiten und sähe sonst einen alten. */
  const now = useRef(o);
  now.current = o;
  /**
   * Was beim Wechsel der Stufe zu sehen bleiben soll: das Ende, die Zeile am oberen Rand oder eine
   * Fundstelle. Ohne ihn griffe beim Wechsel in den Verlauf die alte, dort gemerkte Position.
   */
  const placeRef = useRef<"end" | "jump" | { seq: number; offset: number } | null>(null);
  const keepPlace = () => {
    const el = o.tailRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    const row = o.stickRef.current ? undefined : [...el.querySelectorAll<HTMLElement>("[data-seq]")].find((node) => node.getBoundingClientRect().bottom > top + 1);
    placeRef.current = row ? { seq: Number(row.getAttribute("data-seq")), offset: row.getBoundingClientRect().top - top } : "end";
  };

  const loadOlder = () =>
    loadOlderEvents({
      api: o.api,
      sessionId: o.sessionId,
      events: o.events,
      tailRef: o.tailRef,
      floorSeqRef: o.floorSeqRef,
      loadingOlderRef: o.loadingOlderRef,
      stickRef: o.stickRef,
      awayRef: o.awayRef,
      jumpHoldRef: o.jumpHoldRef,
      anchorRef: o.anchorRef,
      setOlderNote: o.setOlderNote,
      setEvents: o.setEvents,
    });

  const jumpToSeq = async (seq: number): Promise<void> => {
    o.setActiveTab("chat");
    o.jumpHoldRef.current = seq;
    let lastFloor = Number.POSITIVE_INFINITY;
    for (let tries = 0; tries < 30; tries++) {
      const floor = o.floorSeqRef.current || o.events[0]?.seq || 0;
      if (o.loadingOlderRef.current) {
        await new Promise((r) => setTimeout(r, 120));
        continue;
      }
      if (floor <= 1 || seq >= floor) break;
      if (floor >= lastFloor) break;
      lastFloor = floor;
      await loadOlder();
    }
    // Nachgeladene Seiten stehen erst nach dem nächsten Zeichnen im Stand.
    for (let tries = 0; tries < 20 && !now.current.events.some((e) => e.seq === seq); tries++)
      await new Promise((r) => setTimeout(r, 16));
    const { chatEvents, filter, live, showPreset } = now.current;
    const target = revealAt(chatEvents, seq, filter, live);
    if (target.preset !== filter) {
      if (levelOf(target.preset) !== levelOf(filter)) placeRef.current = "jump";
      showPreset(target.preset);
    }
    // BUG-0471: auch die Zeile rechnet mit dem Anfang — ein späterer Abschnitt einer Nachricht hält ihre Zeile offen.
    o.setReveal({ seq: target.place?.anchor ?? seq, tick: Date.now() });
    o.jumpIsHitRef.current = true;
    o.jumpSeqRef.current = target.place?.anchor ?? seq;
    o.setJumpTick((n) => n + 1);
    o.jumpHoldRef.current = null;
  };

  const seqFromHash = (): number | null => {
    const anchor = new RegExp(
      `sessions/${escapeForRegExp(o.sessionId)}(?:/[^/]+)*/seq/(\\d+)$`,
    );
    const m = anchor.exec(location.hash);
    return m ? Number(m[1]) : null;
  };

  const runJump = (seq: number): void => {
    void (async () => {
      await jumpToSeq(seq);
      for (let tries = 0; tries < 120 && o.jumpSeqRef.current !== null; tries++) {
        await new Promise((r) => setTimeout(r, 50));
      }
      if (seqFromHash() === null && location.hash.includes("/seq/")) {
        history.replaceState(
          null,
          "",
          sessionFrame.sessionHash(o.sessionId, remoteHost(o.hostId)),
        );
      }
    })();
  };

  useEffect(() => {
    const place = placeRef.current;
    if (place !== null) {
      o.stickRef.current = place === "end";
      return;
    }
    const saved = sessionFrame.device.readTailScroll(o.sessionId, o.activeTab);
    o.stickRef.current = saved === null;
    o.awayRef.current = false;
    o.jumpSeqRef.current = null;
    o.openTurnsRef.current.clear();
    if (saved === null) return;
    let done = false;
    let raf = 0;
    let tries = 0;
    const apply = () => {
      if (done) return;
      const node = o.tailRef.current;
      if (!node || node.scrollHeight <= node.clientHeight + 8) return;
      node.scrollTop = saved;
      o.stickRef.current = false;
      done = true;
    };
    const tick = () => {
      apply();
      if (!done && ++tries < 180) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const el = o.tailRef.current;
    const ro = el ? new ResizeObserver(apply) : null;
    if (el && ro) ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [o.activeTab, o.sessionId]);

  useLayoutEffect(() => {
    const place = placeRef.current;
    const el = o.tailRef.current;
    if (!el || place === null || place === "jump") return;
    const row = place === "end" ? null : resolveSeqNode(place.seq);
    if (row && place !== "end") el.scrollTop += row.getBoundingClientRect().top - el.getBoundingClientRect().top - place.offset;
    else el.scrollTop = el.scrollHeight;
  }, [o.filter]);
  // Nach dem Reiter-Effekt oben: die Merkstelle gilt für genau einen Wechsel.
  useEffect(() => {
    placeRef.current = null;
  }, [o.filter]);

  useLayoutEffect(() => {
    if (o.activeTab !== "chat" && o.activeTab !== "verlauf") return;
    if (o.stickRef.current && Date.now() > o.jumpHoldUntilRef.current)
      o.tailRef.current?.scrollTo({ top: o.tailRef.current.scrollHeight });
  }, [o.tailMaxHeight, o.activeTab]);

  useEffect(() => {
    const measure = () => {
      fitSessionMenu(o.menuRef.current);
      const tail = o.tailRef.current;
      const dock = o.dockRef.current;
      if (!tail || !dock) return;
      const frame = tail.closest<HTMLElement>("[data-tile]");
      const scrollY = window.scrollY;
      const tailTop = tail.getBoundingClientRect().top + scrollY;
      const bottom = frame
        ? frame.getBoundingClientRect().bottom + scrollY
        : window.innerHeight + scrollY;
      const available =
        bottom - tailTop - dock.getBoundingClientRect().height - 8;
      o.setTailMaxHeight(Math.max(48, Math.floor(available)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (o.dockRef.current) observer.observe(o.dockRef.current);
    if (o.tailRef.current?.parentElement)
      observer.observe(o.tailRef.current.parentElement);
    const frame = o.tailRef.current?.closest<HTMLElement>("[data-tile]");
    if (frame) observer.observe(frame);
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, []);

  useLayoutEffect(() => {
    if (o.activeTab !== "chat" && o.activeTab !== "verlauf") return;
    const el = o.tailRef.current;
    if (!el) return;
    const seq = o.jumpSeqRef.current;
    if (seq !== null) {
      let raf = 0;
      let tries = 0;
      const attempt = () => {
        if (o.jumpSeqRef.current !== seq) return;
        const node =
          o.tailRef.current?.querySelector<HTMLElement>(`[data-seq="${seq}"]`) ??
          (tries > 8 ? resolveSeqNode(seq) : null);
        if (node) {
          o.jumpSeqRef.current = null;
          const hit = o.jumpIsHitRef.current;
          const box = o.tailRef.current?.getBoundingClientRect();
          if (box && node.getBoundingClientRect().top < box.top - 8) {
            o.stickRef.current = false;
            if (hit) o.jumpHoldUntilRef.current = Date.now() + 8_000;
            node.scrollIntoView({ behavior: "auto", block: "start" });
          } else if (hit) {
            o.jumpHoldUntilRef.current = Date.now() + 4_000;
          }
          if (!hit) return;
          node.classList.add("hit-target");
          window.setTimeout(() => node.classList.remove("hit-target"), 2200);
          return;
        }
        if (++tries < 300) raf = requestAnimationFrame(attempt);
        else o.jumpSeqRef.current = null;
      };
      attempt();
      return () => cancelAnimationFrame(raf);
    }
    if (o.stickRef.current && Date.now() > o.jumpHoldUntilRef.current)
      el.scrollTo({ top: el.scrollHeight });
  }, [o.events, o.chatEvents, o.liveText, o.activeTab, o.filter, o.sessionId, o.jumpTick]);

  useEffect(() => {
    const on = () => {
      const seq = seqFromHash();
      if (seq !== null) o.pendingSeqRef.current = seq;
      o.setHashTick((n) => n + 1);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  useEffect(() => {
    const neuAusAdresse = o.pendingSeqRef.current !== null;
    const seq = o.pendingSeqRef.current ?? o.initialSeq ?? seqFromHash();
    if (seq === null || seq === undefined || !o.events.length) return;
    const marker =
      o.seqAt ??
      (neuAusAdresse ? `bitte:${o.hashTick}:${seq}` : `seq:${seq}`);
    if (o.jumpedSeqRef.current === marker) return;
    o.jumpedSeqRef.current = marker;
    o.pendingSeqRef.current = null;
    runJump(seq);
  }, [o.initialSeq, o.seqAt, o.events.length, o.sessionId, o.hashTick]);

  useLayoutEffect(() => {
    const a = o.anchorRef.current;
    const el = o.tailRef.current;
    if (!a || !el) return;
    if ((o.events[0]?.seq ?? Infinity) > a.floor) return;
    o.anchorRef.current = null;
    const row = (el.querySelector(`.event.assistant[data-seq="${a.seq}"]`) ??
      el.querySelector(`[data-seq="${a.seq}"]`)) as HTMLElement | null;
    if (row)
      el.scrollTop =
        el.scrollTop +
        (row.getBoundingClientRect().top - el.getBoundingClientRect().top) -
        a.offset;
  }, [o.events]);

  const jumpTo = (anchor: string) => {
    o.tailRef.current
      ?.querySelector(`[id="${CSS.escape(anchor)}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return { keepPlace, loadOlder, jumpToSeq, jumpTo, seqFromHash, runJump };
}
