import { z } from "zod";

/**
 * EPIC-P104 (ADR-0147): der Vertrag des Medien-Hubs. Tab-Registry, Kontroll-Fenster
 * und Paste-Formulare. cliamp ist eine externe, versionierte Abhängigkeit — das
 * Beobachtete steht hier als loses Hüllschema, was wir senden, ist eng.
 */

export const MEDIA_TAB_KINDS = ["bridge", "embed", "native"] as const;

export const MediaTabSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  /** i18n-Schlüssel; die Seite rendert Tabs aus der Registry, nie aus harten Zweigen. */
  labelKey: z.string().min(1),
  kind: z.enum(MEDIA_TAB_KINDS),
  order: z.number().int().min(0),
  /** nur für kind "embed" gesetzt; https, nie Loopback. */
  embedUrl: z.url().optional(),
  /** die Träger des Streaming-Tabs: Anbieter mit Embed- und extern-URL (T104.8). */
  embedProviders: z.array(z.object({ id: z.string(), label: z.string(), embedUrl: z.url().refine((u) => new URL(u).protocol === "https:"), externalUrl: z.url() })).optional(),
  /** Anmeldpunkt für spätere Epics — wird als Platzhalterkarte gerendert. */
  placeholder: z.boolean().optional(),
});
export type MediaTab = z.infer<typeof MediaTabSchema>;

/** Die Registry des Medien-Hubs (P104). Ein Eintrag pro Tab; die Sidebar bleibt ein Eintrag. */
export const MEDIA_TAB_REGISTRY: readonly MediaTab[] = [
  { id: "analyse", labelKey: "media.tab_analyse", kind: "native", order: 10 },
  { id: "player", labelKey: "media.tab_player", kind: "bridge", order: 20 },
  { id: "youtube", labelKey: "media.tab_youtube", kind: "bridge", order: 30 },
  { id: "streaming", labelKey: "media.tab_streaming", kind: "embed", order: 40, embedProviders: [{ id: "deezer", label: "Deezer", embedUrl: "https://www.deezer.com/", externalUrl: "https://www.deezer.com/" }, { id: "spotify", label: "Spotify", embedUrl: "https://open.spotify.com/", externalUrl: "https://open.spotify.com/" }] },
  { id: "games", labelKey: "media.tab_games", kind: "native", order: 90, placeholder: true },
];

/** Probleme der Registry als Sätze; leer = ok. Duplikate sind Fehler, Lücken in der Ordnung nicht. */
export function mediaTabRegistryProblems(tabs: readonly MediaTab[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const orders = new Set<number>();
  for (const tab of tabs) {
    if (ids.has(tab.id)) problems.push(`Tab-Id „${tab.id}“ ist doppelt.`);
    ids.add(tab.id);
    if (orders.has(tab.order)) problems.push(`Tab-Ordnung ${tab.order} ist doppelt (${tab.id}).`);
    orders.add(tab.order);
  }
  return problems;
}

/**
 * Was die Brücke selbst senden darf (PM104-4): die bei cliamp 2.4.1 beobachteten
 * Operationen. Die live gelesenen capabilities bleiben maßgeblich — dieses Fenster
 * ist die Obergrenze dessen, was der Hub je annimmt.
 */
export const PLAYER_CONTROL_OPS = [
  "play",
  "pause",
  "stop",
  "toggle",
  "next",
  "prev",
  "seek",
  "seek.absolute",
  "speed",
  "volume",
  "volume.adjust",
  "mono",
  "shuffle",
  "repeat",
  "device",
  "history",
  "history.clear",
  "playnext.list",
  "queue.list",
  "runtime.status",
  "runtime.toggle",
  "runtime.next",
  "runtime.prev",
  "runtime.queue.list",
] as const;

export const PlayerCallRequestSchema = z.object({
  op: z.enum(PLAYER_CONTROL_OPS),
  params: z.record(z.string(), z.unknown()).optional(),
});
export type PlayerCallRequest = z.infer<typeof PlayerCallRequestSchema>;

/** Paste-Fläche: nur was cliamp nativ kann (YouTube-Provider) — Deezer bleibt der Embed-Weg. */
const PLAYER_URL_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"]);

export function isPlayerUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  return url.protocol === "https:" && PLAYER_URL_HOSTS.has(url.hostname);
}

export const PlayerPasteRequestSchema = z.object({ url: z.url().refine(isPlayerUrl, "nur YouTube-Links (https) landen bei cliamp" ) });
export type PlayerPasteRequest = z.infer<typeof PlayerPasteRequestSchema>;

/** Die cliamp://-URI für einen Paste — Der Link, den `cliamp open` versteht. cliamp
 * kennt als URI-Parameter nur `url` (2.4.1; Praxis 04.12.: ein separates `list=`
 * im Query lehnt es mit „unknown cliamp URI parameter" ab) — Video-Parameter wie
 * list/index reisen daher kodiert im url-Wert mit. */
export function cliampPlayUri(raw: string): string {
  const url = new URL(raw);
  if (url.hostname === "youtu.be") {
    const id = url.pathname.slice(1);
    url.hostname = "www.youtube.com";
    url.pathname = "/watch";
    url.searchParams.set("v", id);
  }
  return `cliamp://play?url=${encodeURIComponent(url.toString())}`;
}

/** NDJSON-Hülle der cliamp-Events (live beobachtet, cliamp 2.4.1); Datenloses bleiben lose. */
export const PlayerEventSchema = z.looseObject({
  event: z.string().min(1),
  seq: z.number().int(),
  time: z.number().optional(),
  retained: z.boolean().optional(),
  data: z.looseObject({}).optional(),
});
export type PlayerEvent = z.infer<typeof PlayerEventSchema>;

/** K5: Alles Große geht via REST (`remote state`), nie als Event-Payload. */
export const MAX_EVENT_BYTES = 4096;

/** Antwort von GET /api/player — der Status, den die Brücke kennt, plus Snapshot (K5: hier, nicht im Event). */
export const PlayerStateResponseSchema = z.object({
  status: z.object({
    status: z.enum(["running", "starting", "unavailable"]),
    capabilities: z.array(z.string()),
    /** „none“ = keinAusgang, cliamp meldet keinen Abspielweg (PM104-3). */
    device: z.enum(["ok", "none"]),
    detail: z.string().max(300).optional(),
  }),
  snapshot: z.looseObject({}).nullable(),
});
export type PlayerStateResponse = z.infer<typeof PlayerStateResponseSchema>;

/** Ein Paste-Eintrag (JSONL-Historie, K7-konform). */
export const PlayerPasteRecordSchema = z.object({
  id: z.uuid(),
  url: z.url(),
  at: z.iso.datetime(),
  ok: z.boolean(),
  detail: z.string().max(300).optional(),
});
export type PlayerPasteRecord = z.infer<typeof PlayerPasteRecordSchema>;
