import type { HandOver, MediaApiPort, PlayerApiPort } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { MediaFrame } from "./application/frame.ts";
import { MediaFrameContext } from "./application/frame-context.ts";
import { MediaAnalysePage } from "./presentation/MediaAnalysePage.tsx";
import { MediaPage } from "./presentation/MediaPage.tsx";
import { MiniPlayer } from "./presentation/MiniPlayer.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface MediaFeatureDeps {
  media: MediaApiPort;
  player: PlayerApiPort;
  handOver: HandOver;
}

export interface MediaFeature {
  MediaPage: typeof MediaPage;
  MediaAnalysePage: typeof MediaAnalysePage;
  MiniPlayer: typeof MiniPlayer;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: MediaFrame;
}

export function createMediaFeature(deps: MediaFeatureDeps): MediaFeature {
  const frame: MediaFrame = { media: deps.media, player: deps.player, handOver: deps.handOver };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(MediaFrameContext.Provider, { value: frame }, children) as VNode;
  return { MediaPage, MediaAnalysePage, MiniPlayer, Provider, frame };
}
