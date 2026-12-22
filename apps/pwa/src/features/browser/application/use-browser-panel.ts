import { useEffect, useState } from "preact/hooks";
import type { BrowserAction, BrowserStatus } from "@ancientvoid/contracts";
import { useBrowserFrame } from "./frame-context.ts";

/** Browser-Status einer Session (alle 2 s, solange der Reiter sichtbar und online ist) und die Aktionen darauf. */
export function useBrowserPanel(sessionId: string | null, remote: boolean) {
  const { api } = useBrowserFrame();
  const [status, setStatus] = useState<BrowserStatus | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const refresh = () => {
    if (!sessionId || remote) return Promise.resolve();
    return api
      .browserStatus(sessionId)
      .then(setStatus)
      .catch((err) => setError(err instanceof Error ? err.message : "Status nicht lesbar"));
  };
  useEffect(() => {
    void refresh();
    if (!sessionId || remote) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine) void refresh();
    }, 2000);
    return () => clearInterval(timer);
  }, [sessionId, remote]);

  const run = async (fn: () => Promise<BrowserStatus>) => {
    setBusy(true);
    setError("");
    try {
      setStatus(await fn());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Aktion fehlgeschlagen");
      void refresh();
    } finally {
      setBusy(false);
    }
  };

  const isOpen = status?.state === "open";
  const start = (url?: string) => run(() => api.browserOpen(sessionId!, url));
  const navigate = (url: string) =>
    run(() => (isOpen ? api.browserAction(sessionId!, { type: "navigate", url }) : api.browserOpen(sessionId!, url)));
  const act = (action: BrowserAction) => run(() => api.browserAction(sessionId!, action));
  const close = () => run(() => api.browserClose(sessionId!));
  return { status, setStatus, error, setError, busy, online, start, navigate, act, close };
}
