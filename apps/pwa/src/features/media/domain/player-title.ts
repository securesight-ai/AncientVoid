import type { PlayerStateResponse } from "@ancientvoid/contracts";

function label(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Radio liefert den wechselnden Titel getrennt vom Namen der Station. */
export function playerTitle(snapshot: PlayerStateResponse["snapshot"]): string {
  const track = snapshot?.track as Record<string, unknown> | undefined;
  const title = label(track?.stream_title) || label(track?.title);
  const source = label(track?.station) || label(track?.artist);
  return source && title && source !== title ? `${source} — ${title}` : title || source;
}
