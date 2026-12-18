import { describe, expect, it } from "vitest";
import { formatTimestamp, mediaResultMarkdown, parseTimestamp, timestampLink, type MediaResult } from "@ancientvoid/contracts";
import { checkMediaUrl, cleanOcr, defaultMediaIo } from "../../../src/features/media/index.ts";
import { cleanChapters, compactSegments, dHash, hamming, parseVtt, pickFrames, timeChapters } from "../../../src/features/media/application/timeline.ts";

describe("media timeline helpers (T10.5.3/T10.5.5)", () => {
  it("VTT: YouTube's rolling captions give every line once, at its first time", () => {
    const vtt = [
      "WEBVTT",
      "Kind: captions",
      "",
      "00:00:00.000 --> 00:00:02.500 align:start position:0%",
      "Hallo<00:00:00.500><c> und</c><00:00:01.000><c> willkommen</c>",
      "",
      "00:00:02.500 --> 00:00:02.510",
      "Hallo und willkommen",
      "",
      "00:00:02.510 --> 00:00:05.000",
      "Hallo und willkommen",
      "heute &amp; morgen geht es um Tests",
      "",
      "01:02:03.004 --> 01:02:04.000",
      "Ende",
    ].join("\n");
    expect(parseVtt(vtt)).toEqual([
      { startMs: 0, endMs: 2500, text: "Hallo und willkommen" },
      { startMs: 2510, endMs: 5000, text: "heute & morgen geht es um Tests" },
      { startMs: 3_723_004, endMs: 3_724_000, text: "Ende" },
    ]);
  });

  it("segments merge into blocks up to a sentence end or the time limit", () => {
    const segs = [
      { startMs: 0, endMs: 2000, text: "Erstens installieren wir" },
      { startMs: 2000, endMs: 4000, text: "das Paket." },
      { startMs: 4000, endMs: 30_000, text: "Dann ein langer Teil" },
      { startMs: 30_000, endMs: 31_000, text: "und mehr" },
    ];
    expect(compactSegments(segs, 15_000)).toEqual([
      { startMs: 0, endMs: 4000, text: "Erstens installieren wir das Paket." },
      { startMs: 4000, endMs: 30_000, text: "Dann ein langer Teil" },
      { startMs: 30_000, endMs: 31_000, text: "und mehr" },
    ]);
  });

  it("near-duplicate frames go, many frames are thinned evenly", () => {
    const a = dHash(new Uint8Array(72).map((_, i) => (i % 9) * 20));
    const b = dHash(new Uint8Array(72).map((_, i) => 200 - (i % 9) * 20));
    expect(hamming(a, a)).toBe(0);
    expect(hamming(a, b)).toBeGreaterThan(30);
    const frames = [
      { atMs: 0, hash: a },
      { atMs: 1000, hash: a ^ 1n },
      { atMs: 2000, hash: b },
    ];
    expect(pickFrames(frames, 10).map((f) => f.atMs)).toEqual([0, 2000]);
    const many = Array.from({ length: 10 }, (_, i) => ({ atMs: i * 1000, hash: BigInt(i) << BigInt(i * 6) }));
    expect(pickFrames(many, 5, -1).map((f) => f.atMs)).toEqual([0, 2000, 4000, 6000, 8000]);
  });

  it("model chapters are checked; without a model, chapters follow time", () => {
    expect(
      cleanChapters(
        [
          { start: "0:00", title: "Start", summary: "a" },
          { start: "0:00", title: "Doppelt", summary: "b" },
          { start: "9:99:99", title: "Zu spät", summary: "c" },
          { start: 30, title: "Sekunden", summary: "d" },
          { start: "x", title: "Kaputt" },
          { start: "0:40", title: "" },
        ],
        60_000,
      ),
    ).toEqual([
      { startMs: 0, title: "Start", summary: "a" },
      { startMs: 30_000, title: "Sekunden", summary: "d" },
    ]);
    const segs = Array.from({ length: 12 }, (_, i) => ({ startMs: i * 60_000, endMs: i * 60_000 + 5000, text: `Satz ${i} mit einigen Worten mehr als acht hier drin` }));
    const ch = timeChapters(segs, 12 * 60_000);
    expect(ch.map((c) => c.startMs)).toEqual([0, 240_000, 480_000]);
    expect(ch[0]!.summary).toMatch(/…$/);
  });

  it("OCR noise from camera frames is dropped, slide text stays (messlauf 2026-09-24)", () => {
    expect(cleanOcr("p ! .' | 3 . L b ! Bl {58 3 e 1 5 ¢ 4 Y 4 4R ST BN { 4 } | L ‘3 [ Sy { L @ ‘ | -")).toBeNull();
    expect(cleanOcr("e Pon iavaseren & Jove O b AR e i RS b REY B304 29")).toBeNull();
    expect(cleanOcr("VIRTUAL MACHINE HOST MACHINE 4. Operating System\n| ¢ ; ~")).toBe("VIRTUAL MACHINE HOST MACHINE 4. Operating System");
    expect(cleanOcr("tagesschau24-Update & Kivon OpenAl steuert eigenstandig Hackerangriff")).toMatch(/Hackerangriff/);
    expect(cleanOcr("Kapitel 2 Tests mit npm")).toBe("Kapitel 2 Tests mit npm");
  });

  it("timestamps and links", () => {
    expect(formatTimestamp(83_000)).toBe("1:23");
    expect(formatTimestamp(3_723_000)).toBe("1:02:03");
    expect(parseTimestamp("1:02:03")).toBe(3_723_000);
    expect(parseTimestamp("0:45")).toBe(45_000);
    expect(parseTimestamp("abc")).toBeNull();
    expect(timestampLink("https://www.youtube.com/watch?v=abc", 83_500)).toBe("https://www.youtube.com/watch?v=abc&t=83s");
    expect(timestampLink("https://youtu.be/abc", 5000)).toBe("https://youtu.be/abc?t=5s");
    expect(timestampLink("https://example.com/a.mp4", 5000)).toBeNull();
    expect(timestampLink(null, 5000)).toBeNull();
  });

  it("links into the own network, with credentials or other schemes are refused", () => {
    expect(checkMediaUrl("https://www.youtube.com/watch?v=x", defaultMediaIo())).toBeNull();
    for (const bad of ["file:///etc/passwd", "http://localhost:7373/api", "http://127.0.0.1/", "http://10.0.0.5/a.mp4", "http://192.168.1.2/", "http://100.64.0.10:8094/", "http://[::1]/", "https://user:pw@example.com/v", "http://gpubox.tailnet-example.ts.net/", "nope"]) {
      expect(checkMediaUrl(bad, defaultMediaIo()), bad).not.toBeNull();
    }
  });

  it("the Markdown for a session carries timestamps, frame paths and marks descriptions as fallible", () => {
    const r: MediaResult = {
      jobId: "m_1",
      title: "Demo",
      url: "https://youtu.be/x",
      durationSec: 75,
      language: "de",
      transcriptVia: "whisper.cpp (lokal)",
      transcript: [{ startMs: 61_000, endMs: 65_000, text: "Jetzt kommen die Tests." }],
      frames: [{ index: 1, atMs: 0, file: "frame_0001.jpg", description: "Eine Folie.", ocr: "Kapitel 1", via: "tesseract + vl" }],
      chapters: [{ startMs: 60_000, title: "Tests", summary: "Wie man testet." }],
      summary: "Kurz.",
      keyPoints: ["Punkt"],
      summaryVia: "qwen (lokal)",
      notes: ["Hinweis"],
    };
    const md = mediaResultMarkdown(r, (f) => `/data/media/m_1/frames/${f}`);
    expect(md).toContain("[1:01] Jetzt kommen die Tests.");
    expect(md).toContain("- [1:00] **Tests** — Wie man testet.");
    expect(md).toContain("Bild: /data/media/m_1/frames/frame_0001.jpg");
    expect(md).toContain("kann irren");
    expect(md).toContain("Text im Bild: Kapitel 1");
  });
});

describe("media: I/O pro Instanz (T112.124)", () => {
  it("checkMediaUrl prüft Adressen über das I/O des Aufrufers", () => {
    const io = (kind: 0 | 4 | 6) => ({ ...defaultMediaIo(), isIP: () => kind });
    expect(checkMediaUrl("http://10.0.0.5/x", io(4))).not.toBeNull();
    expect(checkMediaUrl("http://10.0.0.5/x", io(0))).toBeNull();
    expect(checkMediaUrl("http://10.0.0.5/x", io(4))).not.toBeNull();
  });
});
