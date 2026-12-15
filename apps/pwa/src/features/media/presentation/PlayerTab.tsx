import { useEffect, useRef, useState } from "preact/hooks";
import type { PlayerStateResponse } from "@ancientvoid/contracts";
import { mediaFrame } from "../application/frame.ts";
import { Button, Card } from "../../../shared/ui/index.ts";
import { tMedia, type MediaI18nKey } from "../i18n.ts";

/**
 * EPIC-P104 (ADR-0147): Tab Player — Now-Playing, Transport, Queue, Volume.
 * Capability-Gate (PM104-4): was cliamp nicht meldet, wird abgeblendet und nie
 * blind gesendet. Kein Audioausgang bleibt sichtbar (PM104-3). Live-Update über
 * den SSE-Kanal des Hubs, pollender Fallback; Visualizer opt-in (Standard: aus).
 */
const TRANSPORT: { op: string; key: MediaI18nKey }[] = [
  { op: "prev", key: "media.transport_prev" },
  { op: "play", key: "media.transport_play" },
  { op: "pause", key: "media.transport_pause" },
  { op: "stop", key: "media.transport_stop" },
  { op: "next", key: "media.transport_next" },
];

export function PlayerPanel({ status, queue, onCall }: { status: PlayerStateResponse["status"]; queue: { title: string }[]; onCall: (op: string, params?: Record<string, unknown>) => void }) {
  const running = status.status === "running";
  const allowed = (op: string) => running && status.capabilities.includes(op);
  return (
    <div class="media-player">
      <div class={`media-player-status status-${status.status}`}>
        {status.status === "running" ? tMedia("media.player_running") : status.status === "starting" ? tMedia("media.player_starting") : tMedia("media.player_unavailable")}
        {status.device === "none" && <span class="reply-error"> · {tMedia("media.no_audio_out")}</span>}
      </div>
      {status.detail && <div class="dim">{status.detail}</div>}
      <div class="row media-transport" style="gap: 8px; flex-wrap: wrap">
        {TRANSPORT.map((b) => (
          <Button key={b.op} disabled={!allowed(b.op)} title={allowed(b.op) ? undefined : tMedia("media.not_supported")} class={allowed(b.op) ? undefined : "dim"} onClick={() => onCall(b.op)}>
            {tMedia(b.key)}
          </Button>
        ))}
        <label class="media-volume">
          {tMedia("media.volume")}{" "}
          <input type="range" min="0" max="100" disabled={!allowed("volume")} onChange={(e) => onCall("volume", { value: Number((e.target as HTMLInputElement).value) })} />
        </label>
      </div>
      <Card>
        <h3>{tMedia("media.now_playing")}</h3>
        <div class="dim">{tMedia("media.nothing_playing")}</div>
      </Card>
      <Visualizer />
      <Card>
        <h3>{tMedia("media.queue")}</h3>
        {queue.length === 0 && <div class="dim">{tMedia("media.queue_empty")}</div>}
        <ol class="media-queue">
          {queue.map((q, i) => (
            <li key={i}>{q.title}</li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

/** T104.6: Visualizer opt-in — standardmäßig aus (Strom), an dann Bänder vom visstream-SSE. */
function Visualizer() {
  const [on, setOn] = useState(false);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!on || typeof EventSource === "undefined") return;
    const source = new EventSource(mediaFrame().player.visstreamUrl());
    source.addEventListener("visstream", (event) => {
      const c = canvas.current;
      const ctx = c?.getContext("2d");
      if (!c || !ctx) return;
      try {
        const frame = JSON.parse((event as MessageEvent).data) as { bands?: number[] };
        const bands = Array.isArray(frame.bands) ? frame.bands : [];
        ctx.clearRect(0, 0, c.width, c.height);
        const w = c.width / Math.max(bands.length, 1);
        for (const [i, b] of bands.entries()) {
          const h = Math.max(0, Math.min(1, b / 100)) * c.height;
          ctx.fillRect(i * w, c.height - h, w - 2, h);
        }
      } catch {
        /* frame unlesbar — der nächste kommt sicher. */
      }
    });
    return () => source.close();
  }, [on]);
  return (
    <Card>
      <label class="media-visualizer-toggle">
        <input type="checkbox" checked={on} onChange={(e) => setOn((e.target as HTMLInputElement).checked)} /> {tMedia("media.visualizer")}
      </label>
      {on && <canvas class="media-visualizer" ref={canvas} width={480} height={80} />}
    </Card>
  );
}

export function PlayerTab() {
  const [view, setView] = useState<PlayerStateResponse>({ status: { status: "starting", capabilities: [], device: "ok" }, snapshot: null });
  const [queue, setQueue] = useState<{ title: string }[]>([]);
  const refresh = () => {
    void mediaFrame().player
      .status()
      .then(setView)
      .catch(() => undefined);
    void mediaFrame().player
      .call("queue.list")
      .then((res) => {
        const items = ((res.result as { items?: { title: string }[] } | undefined)?.items ?? []).map((x) => ({ title: x.title ?? "" }));
        setQueue(items);
      })
      .catch(() => undefined);
  };
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 2000);
    let source: EventSource | null = null;
    if (typeof EventSource !== "undefined") {
      source = new EventSource(mediaFrame().player.eventsUrl());
      source.addEventListener("player", refresh);
    }
    return () => {
      clearInterval(timer);
      source?.close();
    };
  }, []);
  const call = (op: string, params: Record<string, unknown> = {}) => void mediaFrame().player.call(op, params).then(refresh).catch(() => undefined);
  return <PlayerPanel status={view.status} queue={queue} onCall={call} />;
}
