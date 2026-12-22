import { useEffect, useRef, useState } from "preact/hooks";
import type { PlayerStateResponse } from "@ancientvoid/contracts";
import { useMediaFrame } from "./frame-context.ts";

/** Tab Player: Status plus Queue (nur wenn der Player `queue.list` kann), Poll alle 2 s und SSE; ein Lauf zur Zeit. */
export function usePlayerState() {
  const { player } = useMediaFrame();
  const [view, setView] = useState<PlayerStateResponse>({ status: { status: "starting", capabilities: [], device: "ok" }, snapshot: null });
  const [queue, setQueue] = useState<{ title: string }[]>([]);
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const pending = useRef(false);
  const refresh = () => {
    if (pending.current) return;
    pending.current = true;
    void player
      .status()
      .then(async (next) => {
        setView(next);
        if (!next.status.capabilities.includes("queue.list")) return setQueue([]);
        const res = await player.call("queue.list");
        const result = res.result as { tracks?: { title: string }[]; items?: { title: string }[] } | undefined;
        const items = result?.tracks ?? result?.items;
        if (Array.isArray(items)) setQueue(items);
      })
      .then(() => setReadError(""))
      .catch((err) => setReadError(String(err)))
      .finally(() => {
        pending.current = false;
      });
  };
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 2000);
    const unsubscribe = player.onEvents(refresh);
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, []);
  const call = (op: string, params: Record<string, unknown> = {}) => {
    setError("");
    void player.call(op, params).then(refresh).catch((err) => setError(String(err)));
  };
  return { view, queue, error, readError, call };
}
