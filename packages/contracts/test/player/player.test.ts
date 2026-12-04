// Tier A. EPIC-P104 (ADR-0147): der Vertrag des Medien-Hubs. Registry-Daten,
// Kontroll-Fenster, Paste-Validierung und die K5-Kante — reine Funktionen, keine Prozesse.
import { describe, expect, it } from "vitest";
import {
  MEDIA_TAB_REGISTRY,
  MAX_EVENT_BYTES,
  PlayerCallRequestSchema,
  PlayerEventSchema,
  PlayerPasteRequestSchema,
  cliampPlayUri,
  isPlayerUrl,
  mediaEmbedUrl,
  mediaTabRegistryProblems,
} from "../../src/index.ts";

describe("MediaTab-Registry (T104.2, §3.3)", () => {
  it("ist gültig: Iden und Ordnungen eindeutig, Arten bekannt", () => {
    expect(mediaTabRegistryProblems(MEDIA_TAB_REGISTRY)).toEqual([]);
    expect(MEDIA_TAB_REGISTRY.map((t) => t.id)).toEqual(["player", "youtube", "streaming", "games"]);
  });

  it("die Analyse ist keine Tab-Zeile mehr — sie ist eine eigene Seite (Nutzerauftrag 04.12.), Games ist Platzhalter", () => {
    expect(MEDIA_TAB_REGISTRY.some((t) => t.id === "analyse")).toBe(false);
    expect(MEDIA_TAB_REGISTRY.find((t) => t.id === "games")?.placeholder).toBe(true);
  });

  it("meldet doppelte Ids und doppelte Ordnungen statt still zu schweigen", () => {
    const dup = [
      { id: "a", labelKey: "media.tab.a", kind: "native" as const, order: 1 },
      { id: "a", labelKey: "media.tab.b", kind: "native" as const, order: 2 },
      { id: "b", labelKey: "media.tab.c", kind: "native" as const, order: 2 },
    ];
    expect(mediaTabRegistryProblems(dup)).toHaveLength(2);
  });

  it("der Streaming-Träger meldet Deezer und Spotify mit extern-Url — die Startseite ist kein Embed (Praxis 04.12.)", () => {
    const streaming = MEDIA_TAB_REGISTRY.find((t) => t.id === "streaming");
    expect(streaming?.embedProviders).toEqual([
      { id: "deezer", label: "Deezer", externalUrl: "https://www.deezer.com/" },
      { id: "spotify", label: "Spotify", externalUrl: "https://open.spotify.com/" },
    ]);
  });

  it("mediaEmbedUrl baut die offiziellen Embed-Pfade — nur für Album/Track/Playlist, sonst null", () => {
    expect(mediaEmbedUrl("deezer", "https://www.deezer.com/album/127189877")).toBe("https://widget.deezer.com/widget/dark/album/127189877");
    expect(mediaEmbedUrl("deezer", "https://www.deezer.com/track/1672978362")).toBe("https://widget.deezer.com/widget/dark/track/1672978362");
    expect(mediaEmbedUrl("spotify", "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M")).toBe("https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M");
    expect(mediaEmbedUrl("spotify", "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT")).toBe("https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT");
    expect(mediaEmbedUrl("deezer", "https://www.deezer.com/")).toBeNull();
    expect(mediaEmbedUrl("spotify", "https://open.spotify.com/")).toBeNull();
    expect(mediaEmbedUrl("deezer", "https://open.spotify.com/album/1")).toBeNull();
    expect(mediaEmbedUrl("spotify", "https://www.deezer.com/album/1")).toBeNull();
    expect(mediaEmbedUrl("spotify", "http://open.spotify.com/album/1")).toBeNull();
    expect(mediaEmbedUrl("deezer", "https://www.deezer.com/album/1/extra")).toBeNull();
    expect(mediaEmbedUrl("deezer", "javascript:alert(1)")).toBeNull();
  });
});

describe("Kontroll-Fenster und Paste (T104.2, PM104-4)", () => {
  it("lässt nur beobachtete cliamp-Operationen ins Fass", () => {
    expect(PlayerCallRequestSchema.safeParse({ op: "play", params: {} }).success).toBe(true);
    expect(PlayerCallRequestSchema.safeParse({ op: "queue.list" }).success).toBe(true);
    expect(PlayerCallRequestSchema.safeParse({ op: "ui.click", params: { x: 1 } }).success).toBe(false);
  });

  it("Paste nimmt YouTube (Einzelvideo und Playlist, kurz und lang), sonst nichts", () => {
    expect(isPlayerUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(true);
    expect(isPlayerUrl("https://youtu.be/dQw4w9WgXcQ")).toBe(true);
    expect(isPlayerUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=OLAK5uy_test")).toBe(true);
    expect(isPlayerUrl("https://music.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(true);
    expect(isPlayerUrl("http://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(false);
    expect(isPlayerUrl("https://open.spotify.com/track/dQw4w9WgXcQ")).toBe(false);
    expect(isPlayerUrl("javascript:alert(1)")).toBe(false);
    expect(PlayerPasteRequestSchema.safeParse({ url: "https://youtu.be/dQw4w9WgXcQ" }).success).toBe(true);
    expect(PlayerPasteRequestSchema.safeParse({ url: "https://evil.example/x" }).success).toBe(false);
  });

  it("baut die cliamp://-URI ohne Shell-Metazeichen im Klartext", () => {
    expect(cliampPlayUri("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("cliamp://play?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DdQw4w9WgXcQ");
    const uri = cliampPlayUri("https://www.youtube.com/watch?v=x&list=PL1&x=%24id");
    expect(uri.startsWith("cliamp://play?url=")).toBe(true);
    expect(decodeURIComponent(uri.slice("cliamp://play?url=".length))).toBe("https://www.youtube.com/watch?v=x&list=PL1&x=%24id");
  });

  it("cliamp kennt nur den url-Parameter — list und index reisen kodiert darin mit (Praxis 04.12.)", () => {
    const uri = cliampPlayUri("https://www.youtube.com/watch?v=-pAu40lToXQ&list=RDYNwxu_LPm6w&index=5");
    expect(uri).toBe(`cliamp://play?url=${encodeURIComponent("https://www.youtube.com/watch?v=-pAu40lToXQ&list=RDYNwxu_LPm6w&index=5")}`);
    expect(new URL(uri.replace("cliamp://", "https://cliamp.local/")).searchParams.has("list")).toBe(false);
  });
});

describe("Event-Hüllschema und K5 (T104.2, §3.2)", () => {
  it("das beobachtete NDJSON-Format besteht das Schema", () => {
    const line = { event: "runtime.state", seq: 3, time: 1764850000, retained: true, data: { revision: 2, state: "playing", data: { title: "Lofi" } } };
    expect(PlayerEventSchema.parse(line)).toMatchObject({ event: "runtime.state", seq: 3 });
  });

  it("die 4-KB-Kante ist der Vertrag", () => {
    expect(MAX_EVENT_BYTES).toBe(4096);
    const big = { event: "runtime.state", seq: 4, data: { blob: "x".repeat(5000) } };
    expect(JSON.stringify(big).length > MAX_EVENT_BYTES).toBe(true);
  });
});
