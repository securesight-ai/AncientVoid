import { createSqliteMediaJobs } from "../../../src/features/media/infrastructure/sqlite-job-repository.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { copyFile, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatTimestamp } from "@ancientvoid/contracts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { ablageDoppel, type Ablage } from "../../support/attachment-double.ts";
import { MediaJobs, defaultMediaIo, type MediaJobsOptions, type ToolRunner } from "../../../src/features/media/index.ts";
import { FIXTURE, hasMediaTools, whisperFake, modelFake } from "./media.support.ts";

describe("media jobs (EPIC-P10.5)", () => {
  let dir: string;
  let db: HubDatabase;
  let attachments: Ablage;
  let whisperCalls: string[];
  let modelCalls: string[];
  let toolCalls: string[];

  const io = defaultMediaIo();

  /** Real ffmpeg/ffprobe/tesseract; yt-dlp is played by a stand-in. */
  function runner(ytdlp: { duration?: number; subtitles?: string; live?: boolean; forbidden?: number } = {}): ToolRunner {
    return async (cmd, args, o) => {
      toolCalls.push(`${cmd} ${args.includes("--dump-single-json") ? "meta" : args.includes("--skip-download") ? "subs" : args[0] === "-v" ? "probe" : ""}`.trim());
      if (cmd !== "yt-dlp") return io.runTool(cmd, args, o ?? {});
      const out = args[args.indexOf("-o") + 1] ?? "";
      if (args.includes("--dump-single-json")) {
        return {
          stdout: JSON.stringify({ title: "Demo-Folien", duration: ytdlp.duration ?? 18, is_live: ytdlp.live ?? false, webpage_url: "https://www.youtube.com/watch?v=demo", language: "de", automatic_captions: ytdlp.subtitles ? { "de-orig": [{}] } : {}, subtitles: {} }),
          stderr: "",
        };
      }
      if (args.includes("--skip-download")) {
        await writeFile(out.replace("%(ext)s", "de-orig.vtt"), ytdlp.subtitles ?? "");
        return { stdout: "", stderr: "" };
      }
      if ((ytdlp.forbidden ?? 0) > 0) {
        ytdlp.forbidden!--;
        throw new Error("yt-dlp Exit 1: ERROR: unable to download video data: HTTP Error 403: Forbidden");
      }
      o?.onLine?.("[download]  50.0% of 70KiB");
      await copyFile(FIXTURE, out.replace("%(ext)s", "mp4"));
      o?.onLine?.("[download] 100.0% of 70KiB");
      return { stdout: "", stderr: "" };
    };
  }

  function service(extra: Partial<MediaJobsOptions> = {}): MediaJobs {
    return new MediaJobs(createSqliteMediaJobs(db), {
      dir: join(dir, "media"),
      attachments,
      stt: { url: "http://100.64.0.10:8094/inference", fetch: whisperFake(whisperCalls) },
      summaryModel: { url: "http://100.64.0.10:8081/v1", model: "qwen3-coder", fetch: modelFake(modelCalls) },
      run: runner(),
      io,
      ...extra,
    });
  }

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-media-"));
    db = new HubDatabase(":memory:");
    attachments = ablageDoppel(dir);
    whisperCalls = [];
    modelCalls = [];
    toolCalls = [];
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it.skipIf(!hasMediaTools)("a local file: transcript with timestamps, one key frame per slide with its text, chapters, summary — all local (AC-P10.5-1/2)", async () => {
    const upload = await attachments.save(new Uint8Array(await readFile(FIXTURE)), "slides.mp4", "video/mp4");
    const media = service();
    const job = await media.create({ attachmentId: upload.id, allowCloud: false, language: "auto" });
    await media.idle();
    const done = media.get(job.id)!;
    expect(done.status, JSON.stringify(done.steps)).toBe("done");
    expect(done.durationSec).toBe(18);
    expect(Object.values(done.steps).map((s) => s.status)).toEqual(["done", "done", "done", "done", "done", "done", "done"]);

    const r = (await media.result(job.id))!;
    expect(r.transcript.map((s) => formatTimestamp(s.startMs))).toEqual(["0:00", "0:06", "0:12"]);
    expect(r.transcript.some((s) => s.text.includes("[Musik]"))).toBe(false);
    expect(r.language).toBe("de");
    // Three slides → three frames (scene changes; the 10 fps copies deduplicated).
    expect(r.frames.map((f) => Math.round(f.atMs / 1000))).toEqual([0, 6, 12]);
    expect(r.frames[1]!.ocr).toMatch(/Kapitel 2/);
    expect(r.frames[2]!.ocr).toMatch(/Worktree/);
    expect(r.frames.every((f) => f.description === null)).toBe(true);
    expect(r.chapters.map((c) => [formatTimestamp(c.startMs), c.title])).toEqual([["0:00", "Installation"], ["0:06", "Tests"], ["0:12", "Worktree"]]);
    expect(r.summaryVia).toBe("qwen3-coder (lokal)");
    // The model saw the transcript and the text in the images, with timestamps.
    expect(modelCalls[0]).toContain("[0:06] Führe bitte die Tests mit npm test aus.");
    expect(modelCalls[0]).toMatch(/\[0:06\] \(Bild\) Text: Kapitel 2/);

    // Egress: only own hardware (STT, model) — no third party (AC-P10.5-2).
    expect(done.egress.map((e) => [e.step, e.service, e.own])).toEqual([
      ["audio", "100.64.0.10:8094", true],
      ["summarize", "100.64.0.10:8081", true],
    ]);
    // Raw video gone, results stay (AC-P10.5-4); the session attachment exists (AC-P10.5-5).
    const files = await readdir(media.jobDir(job.id));
    expect(files.some((f) => f.startsWith("source."))).toBe(false);
    expect(files).toEqual(expect.arrayContaining(["result.json", "result.md", "transcript.json", "frames"]));
    expect(existsSync(media.framePath(job.id, "frame_0002.jpg")!)).toBe(true);
    const md = await attachments.text(done.resultAttachmentId!);
    expect(md).toContain("[0:06] **Tests**");
    expect(md).toContain(media.framePath(job.id, "frame_0001.jpg"));
    // K5: the job record stays small — no transcript inside.
    expect(JSON.stringify(done).length).toBeLessThan(4096);
  }, 60_000);

  it.skipIf(!hasMediaTools)("a YouTube link with subtitles: the provider's words, no STT; the source host is logged as egress", async () => {
    const vtt = "WEBVTT\n\n00:00:00.000 --> 00:00:03.000\nStarte eine neue Session\n\n00:00:06.000 --> 00:00:09.000\nTests mit npm\n";
    const media = service({ run: runner({ subtitles: vtt }) });
    const job = await media.create({ url: "https://www.youtube.com/watch?v=demo", allowCloud: false, language: "auto" });
    await media.idle();
    const done = media.get(job.id)!;
    expect(done.status).toBe("done");
    expect(done.title).toBe("Demo-Folien");
    expect(done.steps.audio.via).toBe("automatische Untertitel");
    expect(whisperCalls).toHaveLength(0);
    const r = (await media.result(job.id))!;
    expect(r.url).toBe("https://www.youtube.com/watch?v=demo");
    expect(r.transcript[1]).toMatchObject({ startMs: 6000, text: "Tests mit npm" });
    expect(done.egress.filter((e) => !e.own).map((e) => [e.step, e.service])).toEqual([["fetch", "www.youtube.com"]]);
    expect((await readdir(media.jobDir(job.id))).some((f) => f.startsWith("subs.") || f.startsWith("source."))).toBe(false);
  }, 60_000);

  it.skipIf(!hasMediaTools)("a 403 on the first download is retried once; a second one fails the job in words", async () => {
    const once = service({ run: runner({ forbidden: 1 }) });
    const a = await once.create({ url: "https://www.youtube.com/watch?v=demo", allowCloud: false, language: "auto" });
    await once.idle();
    expect(once.get(a.id)!.status).toBe("done");
    const twice = service({ run: runner({ forbidden: 2 }) });
    const b = await twice.create({ url: "https://www.youtube.com/watch?v=demo", allowCloud: false, language: "auto" });
    await twice.idle();
    expect(twice.get(b.id)).toMatchObject({ status: "failed", error: expect.stringMatching(/403/) });
  }, 60_000);

  it("limits hold before the download: too long or live fails at once, in words", async () => {
    const media = service({ run: runner({ duration: 3 * 3600 }) });
    const job = await media.create({ url: "https://www.youtube.com/watch?v=long", allowCloud: false, language: "auto" });
    await media.idle();
    expect(media.get(job.id)).toMatchObject({ status: "failed", error: expect.stringMatching(/Zu lang \(3:00:00\)/) });
    expect(toolCalls.filter((c) => c === "yt-dlp")).toHaveLength(0); // never downloaded
    await expect(media.create({ url: "http://192.168.1.10/v.mp4", allowCloud: false, language: "auto" })).rejects.toThrow(/Lokale Adressen/);
    const png = await attachments.save(new Uint8Array([1, 2, 3]), "bild.png", "image/png");
    await expect(media.create({ attachmentId: png.id, allowCloud: false, language: "auto" })).rejects.toThrow(/kein Video/);
  });

  it.skipIf(!hasMediaTools)("a hub restart mid-job continues at the unfinished step — finished steps are not repeated (AC-P10.5-3)", async () => {
    const upload = await attachments.save(new Uint8Array(await readFile(FIXTURE)), "slides.mp4", "video/mp4");
    // First hub: speech recognition hangs (then the process "dies").
    const first = service({ stt: { url: "http://100.64.0.10:8094/inference", fetch: whisperFake(whisperCalls, { block: true }) } });
    const job = await first.create({ attachmentId: upload.id, allowCloud: false, language: "de" });
    for (let i = 0; i < 100 && first.get(job.id)!.steps.audio.status !== "running"; i++) await new Promise((r) => setTimeout(r, 50));
    expect(first.get(job.id)!.steps).toMatchObject({ fetch: { status: "done" }, probe: { status: "done" }, audio: { status: "running" } });
    toolCalls = [];
    // Second hub on the same database and directory.
    const second = service();
    expect(second.resume()).toBe(1);
    await second.idle();
    const done = second.get(job.id)!;
    expect(done.status).toBe("done");
    expect(toolCalls).not.toContain("ffprobe probe"); // probe not repeated
    expect(done.steps.audio.detail).toMatch(/Sätze/);
    expect(whisperCalls.at(-1)).toBe("de");
  }, 60_000);

  it.skipIf(!hasMediaTools)("cancel ends a running job visibly and removes the raw video", async () => {
    const upload = await attachments.save(new Uint8Array(await readFile(FIXTURE)), "slides.mp4", "video/mp4");
    const media = service({ stt: { url: "http://stt/inference", fetch: whisperFake(whisperCalls, { block: true }) } });
    const job = await media.create({ attachmentId: upload.id, allowCloud: false, language: "auto" });
    for (let i = 0; i < 100 && media.get(job.id)!.steps.audio.status !== "running"; i++) await new Promise((r) => setTimeout(r, 50));
    media.cancel(job.id);
    await media.idle();
    expect(media.get(job.id)).toMatchObject({ status: "cancelled", steps: { audio: { status: "failed", detail: "abgebrochen" } } });
    expect((await readdir(media.jobDir(job.id))).some((f) => f.startsWith("source."))).toBe(false);
    expect(await media.remove(job.id)).toBe(true);
    expect(media.get(job.id)).toBeUndefined();
  }, 60_000);

  it.skipIf(!hasMediaTools)("Gemini only when the job allows the cloud: then it hears, sees and summarises — and is logged (AC-P10.5-2)", async () => {
    const upload = await attachments.save(new Uint8Array(await readFile(FIXTURE)), "slides.mp4", "video/mp4");
    const geminiCalls: string[] = [];
    const geminiFetch = (async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { contents: { parts: { text?: string; inline_data?: { mime_type: string } }[] }[] };
      const kind = body.contents[0]!.parts[1]?.inline_data?.mime_type ?? "text";
      geminiCalls.push(kind);
      const text =
        kind === "audio/ogg"
          ? JSON.stringify({ segments: [{ start: "0:00", text: "Starte eine Session." }, { start: "0:06", text: "Tests mit npm." }] })
          : kind === "image/jpeg"
            ? JSON.stringify({ description: "Eine farbige Folie mit weißer Schrift.", text: "Kapitel" })
            : JSON.stringify({ summary: "Zusammenfassung von Gemini.", keyPoints: ["A"], chapters: [{ start: "0:00", title: "Alles", summary: "x" }] });
      expect(String(url)).toContain("generativelanguage.googleapis.com");
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const gemini = () => ({ apiKey: "k".repeat(20), model: "gemini-flash-latest", fetch: geminiFetch });

    // Key set, cloud not allowed, no local STT/model: nothing goes to Gemini.
    const local = service({ gemini, stt: undefined, summaryModel: undefined });
    const a = await local.create({ attachmentId: upload.id, allowCloud: false, language: "auto" });
    await local.idle();
    expect(geminiCalls).toHaveLength(0);
    expect(local.get(a.id)).toMatchObject({ status: "done", egress: [], steps: { audio: { status: "skipped" }, summarize: { status: "skipped" } } });
    expect((await local.result(a.id))!.notes.join(" ")).toMatch(/Keine Spracherkennung/);

    // Cloud allowed: transcript, frame descriptions and summary from Gemini, logged per step.
    const b = await local.create({ attachmentId: upload.id, allowCloud: true, language: "auto" });
    await local.idle();
    const done = local.get(b.id)!;
    expect(done.status).toBe("done");
    expect(geminiCalls).toEqual(expect.arrayContaining(["audio/ogg", "image/jpeg", "text"]));
    expect(done.egress.map((e) => [e.step, e.own])).toEqual([
      ["audio", false],
      ["vision", false],
      ["summarize", false],
    ]);
    const r = (await local.result(b.id))!;
    expect(r.transcriptVia).toBe("Gemini (gemini-flash-latest)");
    expect(r.frames[0]!.description).toMatch(/Folie/);
    expect(r.summary).toBe("Zusammenfassung von Gemini.");
  }, 90_000);

  it.skipIf(!hasMediaTools)("the summary model failing keeps the result, with chapters by time and the reason", async () => {
    const upload = await attachments.save(new Uint8Array(await readFile(FIXTURE)), "slides.mp4", "video/mp4");
    const down = (async () => new Response("", { status: 503 })) as unknown as typeof fetch;
    const media = service({ summaryModel: { url: "http://llm/v1", model: "qwen", fetch: down } });
    const job = await media.create({ attachmentId: upload.id, allowCloud: false, language: "auto" });
    await media.idle();
    const done = media.get(job.id)!;
    expect(done.status).toBe("done");
    expect(done.steps.summarize).toMatchObject({ status: "failed", detail: "Modell „qwen“ auf llm meldet HTTP 503 — belegt oder überlastet; dieser Schritt ist gerade nicht möglich. — Ergebnis ohne Zusammenfassung gespeichert." });
    const r = (await media.result(job.id))!;
    expect(r.summary).toBeNull();
    expect(r.chapters.length).toBeGreaterThan(0);
    expect(r.notes.join(" ")).toMatch(/Zusammenfassung fehlgeschlagen/);
    expect(done.resultAttachmentId).not.toBeNull();
  }, 60_000);

  it.skipIf(!hasMediaTools)("BUG-0436: a service that cannot be reached says so — for the summary and for the frame descriptions", async () => {
    const upload = await attachments.save(new Uint8Array(await readFile(FIXTURE)), "slides.mp4", "video/mp4");
    const weg = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const media = service({ summaryModel: { url: "http://llm/v1", model: "qwen", fetch: weg }, vision: { url: "http://vl/v1", model: "vl", fetch: weg } });
    const job = await media.create({ attachmentId: upload.id, allowCloud: false, language: "auto" });
    await media.idle();
    const done = media.get(job.id)!;
    expect(done.status).toBe("done");
    expect(done.steps.summarize).toMatchObject({ status: "failed", detail: "Modell „qwen“ auf llm ist nicht erreichbar — keine Verbindung oder keine Antwort; dieser Schritt ist gerade nicht möglich. — Ergebnis ohne Zusammenfassung gespeichert." });
    // Der Schritt bleibt erledigt (OCR lief), aber der Grund steht am Ende — nicht nur die Zahl.
    expect(done.steps.vision).toMatchObject({ status: "done", detail: expect.stringMatching(/\d+ Beschreibungen fehlgeschlagen \(Bildmodell „vl“ auf vl ist nicht erreichbar — keine Verbindung oder keine Antwort; dieser Schritt ist gerade nicht möglich\.\)$/) });
  }, 60_000);
});
