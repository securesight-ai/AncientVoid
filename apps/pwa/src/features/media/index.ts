import type { HandOver, MediaApiPort, PlayerApiPort } from "./application/ports.ts";
import { resetMedia, wireMedia } from "./application/frame.ts";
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
}

export function createMediaFeature(deps: MediaFeatureDeps): MediaFeature {
  resetMedia();
  wireMedia({ media: deps.media, player: deps.player, handOver: deps.handOver });
  return { MediaPage, MediaAnalysePage, MiniPlayer };
}
