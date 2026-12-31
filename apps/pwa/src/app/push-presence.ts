import { parseAppHash } from "./route.ts";

/**
 * sim/P0083: Antwortet dem Service Worker, ob der Mensch eine Nachricht gerade in diesem Fenster sieht. Nur dann bleibt die
 * Meldung des Betriebssystems aus. Wer nicht antwortet (eingefroren, nicht angemeldet, eigenes Fenster), hat nichts gesehen.
 */

/** So lange nach der letzten Berührung gilt ein offener Chat noch als angesehen; danach liegt das Handy wohl nur da. */
export const ATTENTION_MS = 60_000;

export interface WindowState {
  hash: string;
  visible: boolean;
  touchedAt: number;
}

export function pushSeen(sessionId: string, at: WindowState, now: number): boolean {
  if (!at.visible) return false;
  const route = parseAppHash(at.hash);
  // Die klassische Ansicht meldet selbst: Glocke, Hinweis und Ton. Der Chat hat davon nichts, dort zählt nur die offene Unterhaltung.
  if (route.view !== "chat") return true;
  return sessionId !== "" && route.sessionId === sessionId && now - at.touchedAt < ATTENTION_MS;
}

/** Nach der Anmeldung einmal aufrufen; vorher zeigt die App nichts, was eine Meldung ersetzen könnte. */
export function installPushPresence(): void {
  let touchedAt = Date.now();
  const touched = () => {
    touchedAt = Date.now();
  };
  for (const type of ["pointerdown", "touchmove", "wheel", "keydown"]) window.addEventListener(type, touched, { passive: true, capture: true });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") touched();
  });
  navigator.serviceWorker?.addEventListener("message", (e) => {
    const question = e.data as { type?: string; sessionId?: string } | null;
    if (question?.type !== "ancientvoid:push-seen") return;
    e.ports[0]?.postMessage({ seen: pushSeen(question.sessionId ?? "", { hash: location.hash, visible: document.visibilityState === "visible", touchedAt }, Date.now()) });
  });
}
