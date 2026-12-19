import { useEffect, useState } from "preact/hooks";
import type { PlayerStateResponse } from "@ancientvoid/contracts";
import { useMediaFrame } from "../application/frame-context.ts";
import { Button } from "../../../shared/ui/index.ts";
import { tMedia } from "../i18n.ts";
import { VolumeGlyph } from "./VolumeGlyph.tsx";

/**
 * EPIC-P104 (ADR-0147, Nutzerauftrag 04.12.): Mini-Player — Titel, play/pause, lauter/leiser,
 * sobald ein Medium aktiv ist. Sitz: in der Kachelleiste rechts neben den Layout-Buttons
 * (TileWorkspace); im schmalen Fenster ohne Kachelleiste am Ende der Kopfzeile (App).
 * Daten über die bestehenden Hub-Routen (Status plus SSE-Kanal, pollender
 * Fallback); Capability-Gate (PM104-4) gilt auch hier. Ohne Medium kein
 * Mini-Player — die Leiste bleibt, wie sie ist.
 * BUG-0354: Wie viel vom Mini sichtbar ist, entscheidet die gemessene Stufe (data-mini,
 * mini-space.ts) per CSS — der Baum bleibt derselbe.
 */
export interface MiniPlayerBarProps {
  visible: boolean;
  playing: boolean;
  title: string;
  allowed: (op: string) => boolean;
  onToggle: () => void;
  onVolume: (delta: number) => void;
  onOpen: () => void;
  /** In der Stufe „paar“ stehen leiser/lauter im Menü unter der Lautstärke-Taste: offen oder zu. */
  volumeOpen: boolean;
  onVolumeMenu: () => void;
}

/** Reiner Baum (ohne Hooks) — im Komponententest ausgeführt wie modal.test.tsx. */
export function MiniPlayerBar({ visible, playing, title, allowed, onToggle, onVolume, onOpen, volumeOpen, onVolumeMenu }: MiniPlayerBarProps) {
  if (!visible) return null;
  const gate = (op: string) => (allowed(op) ? undefined : tMedia("media.not_supported"));
  const volume = (delta: number, label: string) => ({
    "aria-label": label,
    title: gate("volume.adjust") ?? label,
    disabled: !allowed("volume.adjust"),
    onClick: () => {
      if (allowed("volume.adjust")) onVolume(delta);
    },
  });
  return (
    <div class="media-mini" data-testid="media-mini">
      <button class="media-mini-open" type="button" onClick={onOpen} title={tMedia("media.mini_open")}>
        <span class="media-mini-glyph" aria-hidden="true">{playing ? "⏸" : "⏵"}</span>
        <span class="media-mini-title">{title}</span>
      </button>
      <Button
        icon
        size="sm"
        aria-label={playing ? tMedia("media.transport_pause") : tMedia("media.transport_play")}
        title={gate("toggle") ?? (playing ? tMedia("media.transport_pause") : tMedia("media.transport_play"))}
        disabled={!allowed("toggle")}
        onClick={() => {
          if (allowed("toggle")) onToggle();
        }}
      >
        {playing ? "⏸" : "⏵"}
      </Button>
      <div
        class="media-mini-volume"
        onBlur={(e) => {
          if (volumeOpen && !e.currentTarget.contains(e.relatedTarget as Node | null)) onVolumeMenu();
        }}
        onKeyDown={(e) => e.key === "Escape" && volumeOpen && onVolumeMenu()}
      >
        <Button
          class="media-mini-volume-open"
          icon
          size="sm"
          aria-label={tMedia("media.volume")}
          title={gate("volume.adjust") ?? tMedia("media.volume")}
          aria-expanded={volumeOpen}
          disabled={!allowed("volume.adjust")}
          onClick={() => {
            if (allowed("volume.adjust")) onVolumeMenu();
          }}
        >
          <VolumeGlyph />
        </Button>
        <div class="media-mini-volume-menu">
          <Button icon size="sm" {...volume(-5, tMedia("media.volume_down"))}>
            −
          </Button>
          <Button icon size="sm" {...volume(5, tMedia("media.volume_up"))}>
            +
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Container: Status vom Hub, Live-Update über den SSE-Kanal, pollender Fallback. */
export function MiniPlayer() {
  const mediaFrame = useMediaFrame();
  const [view, setView] = useState<PlayerStateResponse | null>(null);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const refresh = () => {
    void mediaFrame.player
      .status()
      .then(setView)
      .catch(() => undefined);
  };
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 5000);
    const unsubscribe = mediaFrame.player.onEvents(refresh);
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, []);
  const snapshot = view?.snapshot as { state?: string; track?: { title?: string; artist?: string } } | null;
  if (view?.status.status !== "running" || !snapshot?.track?.title) return null;
  const allowed = (op: string) => view.status.capabilities.includes(op);
  const { title, artist } = snapshot.track;
  return (
    <MiniPlayerBar
      visible
      playing={snapshot.state === "playing"}
      title={artist ? `${title} — ${artist}` : title}
      allowed={allowed}
      onToggle={() => void mediaFrame.player.call("toggle").then(refresh).catch(() => undefined)}
      onVolume={(delta) => void mediaFrame.player.call("volume.adjust", { value: delta }).then(refresh).catch(() => undefined)}
      onOpen={() => {
        window.location.hash = "#/medien/player";
      }}
      volumeOpen={volumeOpen}
      onVolumeMenu={() => setVolumeOpen((open) => !open)}
    />
  );
}
