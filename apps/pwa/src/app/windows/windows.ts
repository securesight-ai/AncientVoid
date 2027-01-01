import { clampWindow, type WindowGeometry } from "../../features/settings/infrastructure/presets.ts";
import { presets } from "../presets.ts";
import { useEffect, useMemo, useState } from "preact/hooks";
import { dropFeatures, type DropPoint } from "./drag.ts";
import { applyWindowMessage, parseWindowMessage, HEARTBEAT_MS, type PanelTarget, popoutUrl, pruneWindows, targetKey, WINDOW_CHANNEL, windowFor, windowName, type WindowEntry, type WindowMessage, type WindowRegistry, type WindowTarget } from "./protocol.ts";

/**
 * EPIC-P34 T34.10 (ADR-0053): die Seite des Kanals. Jede Seite (Hauptfenster wie eigenes Fenster) führt dieselbe
 * Liste der lebenden Fenster, gespeist aus `hello`/`heartbeat`/`bye` und mit Ablauf nach `WINDOW_TTL_MS`.
 */
let registry: WindowRegistry = {};
let channel: BroadcastChannel | null = null;
let starts = 0;
let pruneTimer: ReturnType<typeof setInterval> | null = null;
const subscribers = new Set<() => void>();
const handlers = new Set<(msg: WindowMessage) => void>();

function publish(next: WindowRegistry): void {
  registry = next;
  subscribers.forEach((fn) => fn());
}

export function getOpenWindows(): WindowRegistry {
  return registry;
}

export function postWindowMessage(msg: WindowMessage): void {
  channel?.postMessage(msg);
}

/** Wer reagieren will (Hauptfenster auf `return`, Fenster auf `focus`/`ping`), hängt sich hier ein. */
export function onWindowMessage(handler: (msg: WindowMessage) => void): () => void {
  handlers.add(handler);
  return () => handlers.delete(handler);
}

/** Öffnet den Kanal (einmal je Seite, zählt Aufrufer) und fragt bestehende Fenster nach einem neuen `hello`. */
export function startWindowHub(): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  if (starts++ === 0) {
    channel = new BroadcastChannel(WINDOW_CHANNEL);
    channel.onmessage = (e: MessageEvent) => {
      const msg = parseWindowMessage(e.data);
      if (!msg) return;
      publish(applyWindowMessage(registry, msg, Date.now()));
      handlers.forEach((fn) => fn(msg));
    };
    pruneTimer = setInterval(() => {
      // Verdeckte Fenster bremst der Browser: ihr Herzschlag stockt, auf eine Nachfrage antworten sie sofort.
      if (Object.values(registry).some((e) => Date.now() - e.lastSeen > 2 * HEARTBEAT_MS)) channel?.postMessage({ type: "ping" } satisfies WindowMessage);
      const next = pruneWindows(registry, Date.now());
      if (Object.keys(next).length !== Object.keys(registry).length) publish(next);
    }, 3000);
    channel.postMessage({ type: "ping" } satisfies WindowMessage);
  }
  return () => {
    if (--starts > 0) return;
    channel?.close();
    channel = null;
    if (pruneTimer) clearInterval(pruneTimer);
    pruneTimer = null;
    registry = {};
  };
}

/** EPIC-P115: Änderungen der Fensterliste ohne Hook — für Verdrahtung außerhalb des Baums. */
export function subscribeWindows(listener: () => void): () => void {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}

/** Ein Fenster meldet sich an, hält sich lebendig und verabschiedet sich. `on` sieht jede fremde Nachricht. */
export function announceWindow(id: string, target: WindowTarget, on?: { beat?: () => void; message?: (msg: WindowMessage) => void }): () => void {
  const stop = startWindowHub();
  const hello = () => {
    on?.beat?.();
    postWindowMessage({ type: "hello", id, target });
  };
  const off = onWindowMessage((msg) => {
    if (msg.type === "ping") hello();
    if (msg.type === "focus" && msg.id === id) {
      window.focus();
      // Prüfbar ohne Bildschirm: Browser dürfen `focus()` ohne Nutzeraktion verweigern.
      document.documentElement.dataset.focusRequests = String(Number(document.documentElement.dataset.focusRequests ?? "0") + 1);
    }
    on?.message?.(msg);
  });
  hello();
  const beat = setInterval(() => {
    on?.beat?.();
    postWindowMessage({ type: "heartbeat", id });
  }, HEARTBEAT_MS);
  const bye = () => postWindowMessage({ type: "bye", id, target });
  window.addEventListener("pagehide", bye);
  return () => {
    clearInterval(beat);
    off();
    window.removeEventListener("pagehide", bye);
    bye();
    stop();
  };
}

export function useOpenWindows(): WindowRegistry {
  const [snapshot, setSnapshot] = useState(registry);
  useEffect(() => subscribeWindows(() => setSnapshot(registry)), []);
  return snapshot;
}

/** Nur eigene Fenster mit einem Inhalt. Weitere Bildschirme (EPIC-P128) stehen im selben Register, sind aber ganze Apps. */
export type PanelWindows = Record<string, WindowEntry & { target: PanelTarget }>;
export const getPanelWindows = (reg: WindowRegistry = registry): PanelWindows =>
  Object.fromEntries(Object.entries(reg).filter((e): e is [string, PanelWindows[string]] => e[1].target.kind !== "desk"));
export function usePanelWindows(): PanelWindows {
  const open = useOpenWindows();
  return useMemo(() => getPanelWindows(open), [open]);
}

export function isPopoutWindow(): boolean {
  return new URLSearchParams(location.search).get("window") === "1";
}

/** So lange hat der Browser Zeit, das Fenster wirklich zu schließen. */
const CLOSE_WAIT_MS = 300;
/**
 * Zurück aus einem eigenen Fenster: schließen. Nach einem Browserneustart gilt ein wiederhergestelltes Fenster nicht mehr als vom
 * Skript geöffnet, dann verweigert der Browser das. Der Knopf täte nichts (BUG-0525), also wird das Fenster selbst zur App.
 */
export function leaveWindow(appHash: string): void {
  window.close();
  setTimeout(() => { if (!window.closed) location.replace(`/${appHash}`); }, CLOSE_WAIT_MS);
}

export type PopoutResult = "opened" | "focused" | "blocked";
const HELLO_WAIT_MS = 3000;
/** Ein Bildschirm lädt die ganze App, das dauert länger als eine schlanke Hülle. */
const DESK_WAIT_MS = 10_000;
/** BUG-0245: parallele Öffner vor dem ersten `hello` teilen sich denselben Versuch. */
const pendingOpen = new Map<string, Promise<PopoutResult>>();

/**
 * Öffnet ein eigenes Fenster. Ist das Ziel schon offen, kommt es nach vorn statt doppelt zu entstehen.
 * `noopener`: Das Fenster hat keinen Bezug zum Öffner (ein voller Tail bremst sonst den Haupt-Thread, K2); `window.open`
 * liefert dann immer `null`. Ob es aufging, zeigt allein das `hello` — bleibt es aus, blockiert der Browser Pop-ups.
 * BUG-0245: benannter Browsing-Context + Pending-Lock verhindern Duplikate vor/ohne Register-Treffer.
 */
export function openPopout(target: WindowTarget, drop?: DropPoint, placement?: WindowGeometry): Promise<PopoutResult> {
  const key = targetKey(target);
  const existing = windowFor(registry, target);
  if (existing) {
    postWindowMessage({ type: "focus", id: existing.id });
    return Promise.resolve("focused");
  }
  const inflight = pendingOpen.get(key);
  if (inflight) return inflight;
  const work = new Promise<PopoutResult>((resolve) => {
    let done = false;
    const finish = (result: PopoutResult) => {
      if (done) return;
      done = true;
      off();
      clearTimeout(timer);
      resolve(result);
    };
    const off = onWindowMessage((msg) => {
      if (msg.type === "hello" && targetKey(msg.target) === key) finish("opened");
    });
    const timer = setTimeout(() => finish("blocked"), target.kind === "desk" ? DESK_WAIT_MS : HELLO_WAIT_MS);
    const geometry = clampWindow(placement ?? presets.getPreset().layout.window, { width: screen.availWidth, height: screen.availHeight });
    const features = target.kind === "desk" ? `popup,noopener,noreferrer,width=${window.outerWidth},height=${window.outerHeight}` : (placement || target.kind === "browser" || target.kind === "app") ? `popup,noopener,noreferrer,width=${geometry.width},height=${geometry.height},left=${geometry.left},top=${geometry.top}` : dropFeatures(drop);
    window.open(popoutUrl(target), windowName(target), features);
  }).finally(() => {
    pendingOpen.delete(key);
  });
  pendingOpen.set(key, work);
  return work;
}

export function focusWindowFor(target: WindowTarget): boolean {
  const existing = windowFor(registry, target);
  if (!existing) return false;
  postWindowMessage({ type: "focus", id: existing.id });
  return true;
}

/** Geometrie bleibt gerätelokal, unabhängig vom Hub-Zustand. */
export function rememberWindowGeometry(target: WindowTarget): void {
  const geometry = { left: window.screenX, top: window.screenY, width: Math.max(280, window.outerWidth), height: Math.max(280, window.outerHeight) };
  localStorage.setItem(`ancientvoid.window-geometry.${targetKey(target)}`, JSON.stringify(geometry));
}
export function windowGeometry(target: WindowTarget): WindowGeometry {
  try {
    const g = JSON.parse(localStorage.getItem(`ancientvoid.window-geometry.${targetKey(target)}`) ?? "null") as WindowGeometry | null;
    if (g && [g.left, g.top, g.width, g.height].every(Number.isFinite) && g.width >= 280 && g.height >= 280) return g;
  } catch { /* Ein alter Geometrieeintrag ist kein Fensterverlust. */ }
  return presets.getPreset().layout.window;
}
