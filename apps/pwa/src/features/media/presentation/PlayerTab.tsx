import { playerTitle } from "../domain/player-title.ts";
import { dbZuProzent, prozentZuDb } from "../domain/laerstaerke.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import { PLAYER_STATIONS, type PlayerStateResponse } from "@ancientvoid/contracts";
import { useMediaFrame } from "../application/frame-context.ts";
import { usePlaySource } from "../application/use-play-source.ts";
import { usePlayerState } from "../application/use-player-state.ts";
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

export function PlayerPanel({ status, snapshot, queue, onCall }: { snapshot?: PlayerStateResponse["snapshot"]; status: PlayerStateResponse["status"]; queue: { title: string }[]; onCall: (op: string, params?: Record<string, unknown>) => void }) {
  const title = playerTitle(snapshot ?? null);
  const running = status.status === "running";
  const allowed = (op: string) => running && status.capabilities.includes(op);
  // BUG-0503: Der Regler zeigt die Lautstärke, die der Spieler meldet (dB → Prozent), und hält die Stellung,
  // die die Hand gerade gewählt hat, bis er sie meldet — so springt er nicht zurück.
  const gemeldet = dbZuProzent(snapshot?.volume);
  const [gestellt, setStellt] = useState<number | null>(null);
  useEffect(() => setStellt(null), [gemeldet]);
  return (
    <div class="media-player">
      <div class={`media-player-status status-${status.status}`}>
        {status.status === "running" ? tMedia("media.player_running") : status.status === "starting" ? tMedia("media.player_starting") : tMedia("media.player_unavailable")}
        {status.device === "none" && <span class="reply-error"> · {tMedia("media.no_audio_out")}</span>}
      </div>
      {status.detail && <div class="dim">{status.detail}</div>}
      <Card>
        <h3>{tMedia("media.now_playing")}</h3>
        <strong aria-live="polite">{title || tMedia("media.nothing_playing")}</strong>
      </Card>
      <div class="row media-transport" style="gap: 8px; flex-wrap: wrap">
        {TRANSPORT.map((b) => (
          <Button key={b.op} disabled={!allowed(b.op)} title={allowed(b.op) ? undefined : tMedia("media.not_supported")} class={allowed(b.op) ? undefined : "dim"} onClick={() => onCall(b.op)}>
            {tMedia(b.key)}
          </Button>
        ))}
        <label class="media-volume">
          {tMedia("media.volume")}{" "}
          <input type="range" min="0" max="100" value={gestellt ?? gemeldet ?? undefined} disabled={!allowed("volume")} onChange={(e) => { const stelle = Number((e.target as HTMLInputElement).value); setStellt(stelle); onCall("volume", { value: prozentZuDb(stelle) }); }} />
        </label>
      </div>
      <Sources disabled={!allowed("play") || status.device === "none"} />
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

function Sources({ disabled }: { disabled: boolean }) {
  const [query, setQuery] = useState("");
  const { busy, error, play } = usePlaySource(disabled);
  return <Card>
    <h3>{tMedia("media.radio")}</h3>
    <div class="media-sources">
      {(Object.keys(PLAYER_STATIONS) as (keyof typeof PLAYER_STATIONS)[]).map(station =>
        <Button key={station} disabled={disabled || busy} onClick={() => void play({ station })}>{PLAYER_STATIONS[station]}</Button>)}
    </div>
    <form class="media-sources" onSubmit={e => { e.preventDefault(); if (query.trim()) void play({ query: query.trim() }); }}>
      <input type="search" class="media-url" maxLength={160} value={query} aria-label={tMedia("media.search_title")} placeholder={tMedia("media.search_title")} onInput={e => setQuery(e.currentTarget.value)} />
      <Button type="submit" disabled={disabled || busy || !query.trim()}>{busy ? "…" : tMedia("media.search_play")}</Button>
    </form>
    {error && <div role="alert" class="reply-error">{error}</div>}
  </Card>;
}

/** T104.6: Visualizer opt-in — standardmäßig aus (Strom), an dann Bänder vom visstream-SSE. */
function Visualizer() {
  const mediaFrame = useMediaFrame();
  const [on, setOn] = useState(false);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!on) return;
    return mediaFrame.player.onVisstream((data) => {
      const c = canvas.current;
      const ctx = c?.getContext("2d");
      if (!c || !ctx) return;
      try {
        const frame = JSON.parse(data) as { bands?: number[] };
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
  const { view, queue, error, readError, call } = usePlayerState();
  return (
    <>
      {(error || readError) && <div role="alert" class="reply-error">{error || readError}</div>}
      <PlayerPanel snapshot={view.snapshot} status={view.status} queue={queue} onCall={call} />
    </>
  );
}
