import { useEffect, useState } from "preact/hooks";
import type { PlayerStateResponse } from "@ancientvoid/contracts";
import { useMediaFrame } from "./frame-context.ts";

/** Mini-Player: Status vom Hub, Live-Update über den SSE-Kanal, pollender Fallback (5 s); Befehle laden den Stand neu. */
export function useMiniPlayer() {
  const { player } = useMediaFrame();
  const [view, setView] = useState<PlayerStateResponse | null>(null);
  const refresh = () => {
    void player
      .status()
      .then(setView)
      .catch(() => undefined);
  };
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 5000);
    const unsubscribe = player.onEvents(refresh);
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, []);
  const command = (op: string, params?: Record<string, unknown>) => void player.call(op, params).then(refresh).catch(() => undefined);
  return {
    view,
    toggle: () => command("toggle"),
    adjustVolume: (delta: number) => command("volume.adjust", { value: delta }),
  };
}
