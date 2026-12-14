import type { DiscoveredSession } from "./types.ts";

/** "vor 5 min" — how old the observation is (EPIC-P5 §3: explicit age). */
export function observedAgo(observedAt: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(observedAt).getTime()) / 1000));
  if (!Number.isFinite(seconds)) return "Zeit unbekannt";
  if (seconds < 60) return "gerade eben";
  if (seconds < 3600) return `vor ${Math.floor(seconds / 60)} min`;
  if (seconds < 86_400) return `vor ${Math.floor(seconds / 3600)} h`;
  return `vor ${Math.floor(seconds / 86_400)} d`;
}

/** First line of the card: what the session is about. */
export function discoveryHeading(
  item: Pick<DiscoveredSession, "title" | "nativeSessionId" | "hubSessionId">,
): { text: string; untitled: boolean } {
  if (item.title) return { text: item.title, untitled: false };
  const id = item.nativeSessionId ?? item.hubSessionId ?? "";
  return { text: id ? `Ohne Titel · ${id.slice(0, 8)}` : "Ohne Titel", untitled: true };
}
