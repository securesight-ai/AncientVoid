import { useEffect, useState } from "preact/hooks";
import type { BrowserAction, BrowserPick, BrowserStatus } from "@ancientvoid/contracts";
import { useBrowserFrame } from "./frame-context.ts";

/** Standbild des Browsers (alle 500 ms) und die Eingaben darauf; Fehler gehen an `onError`. */
export function useBrowserViewport(sessionId: string, isOpen: boolean, onStatus: (s: BrowserStatus) => void, onError: (m: string) => void) {
  const { api } = useBrowserFrame();
  const [frame, setFrame] = useState<{ url: string; at: Date } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setFrame(null);
      return;
    }
    let alive = true;
    let last: string | null = null;
    const tick = async () => {
      if (!alive || document.visibilityState !== "visible" || !navigator.onLine) return;
      try {
        const url = await api.browserFrame(sessionId);
        if (!alive) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (url) {
          if (last) URL.revokeObjectURL(last);
          last = url;
          setFrame({ url, at: new Date() });
        }
      } catch {
        /* nächster Tick; Offline-Zustand zeigt das letzte Bild */
      }
    };
    void tick();
    const timer = setInterval(tick, 500);
    return () => {
      alive = false;
      clearInterval(timer);
      if (last) URL.revokeObjectURL(last);
    };
  }, [sessionId, isOpen]);

  const act = (action: BrowserAction) =>
    api
      .browserAction(sessionId, action)
      .then(onStatus)
      .catch((err) => onError(err instanceof Error ? err.message : "Aktion fehlgeschlagen"));

  /** Element an der Stelle wählen: `onPicked` bekommt es; bei Fehler geht die Meldung an `onError`. */
  const pickAt = async (x: number, y: number, onPicked: (pick: BrowserPick) => void): Promise<void> => {
    try {
      onPicked(await api.browserPick(sessionId, x, y));
    } catch (err) {
      onError(err instanceof Error ? err.message : "Auswahl fehlgeschlagen");
    }
  };

  const downloadScreenshot = async () => {
    const u = await api.browserBlobUrl(`/api/sessions/${sessionId}/browser/screenshot`);
    const a = document.createElement("a");
    a.href = u;
    a.download = "browser.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 10_000);
  };
  return { frame, act, pickAt, downloadScreenshot };
}
