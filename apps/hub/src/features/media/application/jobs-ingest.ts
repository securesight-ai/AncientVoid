import { join } from "node:path";
import { formatTimestamp, type KeyFrame, type MediaJob, type TranscriptSegment } from "@ancientvoid/contracts";
import { GEMINI_HOST, transcribeGemini, whisperSegments } from "./models.ts";
import { dHash, parseVtt, pickFrames } from "./timeline.ts";
import type { FetchMeta, MediaStepCtx, Probe, StepOutcome, StoredTranscript } from "./jobs-pipeline-types.ts";

/**
 * EPIC-P112 T112.25: fetch/probe/audio/frames — I/O nur über MediaIo.
 */

const CHUNK_SEC = 600;

export async function fetchStep(ctx: MediaStepCtx, job: MediaJob, signal: AbortSignal): Promise<StepOutcome> {
  const dir = ctx.jobDir(job.id);
  await ctx.io.mkdir(dir, { recursive: true, mode: 0o700 });
  if (job.source.kind === "file") {
    await ctx.source(dir);
    await ctx.writeJson(job.id, "meta.json", { title: job.source.name, durationSec: null, url: null, subtitles: null, language: null } satisfies FetchMeta);
    return { detail: `Datei ${job.source.name ?? ""}`.trim(), via: "Upload" };
  }
  const url = job.source.url!;
  const yt = ctx.opts.ytDlp ?? "yt-dlp";
  ctx.egress(job.id, "fetch", url, false);
  const info = JSON.parse((await ctx.run(yt, ["--no-playlist", "--dump-single-json", "--no-warnings", url], { signal, timeoutMs: 120_000 })).stdout) as {
    title?: string;
    duration?: number;
    is_live?: boolean;
    webpage_url?: string;
    language?: string | null;
    subtitles?: Record<string, unknown>;
    automatic_captions?: Record<string, unknown>;
  };
  if (info.is_live) throw new Error("Live-Streams werden nicht analysiert.");
  if (info.duration && info.duration > job.limits.maxDurationSec) throw new Error(`Zu lang (${formatTimestamp(info.duration * 1000)}) — erlaubt sind ${formatTimestamp(job.limits.maxDurationSec * 1000)}.`);
  ctx.patch(job.id, (j) => ({ ...j, title: info.title ?? j.title, durationSec: info.duration ?? null }));
  const lang = job.language !== "auto" ? job.language : (info.language ?? "").slice(0, 2) || null;
  let subtitles: FetchMeta["subtitles"] = null;
  if (lang) {
    const manual = Object.keys(info.subtitles ?? {}).find((k) => k === lang || k.startsWith(`${lang}-`));
    const auto = [`${lang}-orig`, lang].find((k) => k in (info.automatic_captions ?? {}));
    const key = manual ?? auto;
    if (key) {
      try {
        await ctx.run(yt, ["--no-playlist", "--skip-download", manual ? "--write-subs" : "--write-auto-subs", "--sub-langs", key, "--sub-format", "vtt", "-o", join(dir, "subs.%(ext)s"), url], { signal, timeoutMs: 120_000 });
        const file = (await ctx.io.readdir(dir)).find((f) => f.startsWith("subs.") && f.endsWith(".vtt"));
        if (file) {
          await ctx.io.rename(join(dir, file), join(dir, "subs.vtt"));
          subtitles = manual ? "Untertitel" : "automatische Untertitel";
        }
      } catch (err) {
        ctx.opts.log?.("subtitles failed", { id: job.id, error: String(err) });
      }
    }
  }
  for (let attempt = 1; ; attempt++) {
    try {
      await ctx.run(
        yt,
        ["--no-playlist", "--newline", "--no-part", "-f", "bv*[height<=720]+ba/b[height<=720]/bv*+ba/b", "--merge-output-format", "mp4", "--max-filesize", String(job.limits.maxBytes), "-o", join(dir, "source.%(ext)s"), url],
        {
          signal,
          timeoutMs: 30 * 60_000,
          onLine: (line) => {
            const m = /\[download\]\s+([\d.]+)%/.exec(line);
            if (m) ctx.progress(job.id, "fetch", Number(m[1]) / 100);
          },
        },
      );
      break;
    } catch (err) {
      if (signal.aborted || attempt >= 2 || !/403|Forbidden|timed out|Connection reset/i.test(String(err))) throw err;
      ctx.opts.log?.("download retry", { id: job.id, error: String(err).slice(0, 200) });
    }
  }
  const src = await ctx.source(dir).catch(() => {
    throw new Error("Nichts heruntergeladen — zu groß (Limit) oder nicht verfügbar.");
  });
  await ctx.writeJson(job.id, "meta.json", { title: info.title ?? null, durationSec: info.duration ?? null, url: info.webpage_url ?? url, subtitles, language: lang } satisfies FetchMeta);
  const mb = (await ctx.io.statSize(src)) / 1024 / 1024;
  return { detail: `${info.title ?? "Video"} · ${mb.toFixed(1)} MB${subtitles ? ` · ${subtitles}` : ""}`, via: "yt-dlp" };
}

export async function probeStep(ctx: MediaStepCtx, job: MediaJob, signal: AbortSignal): Promise<StepOutcome> {
  const src = await ctx.source(ctx.jobDir(job.id));
  const out = JSON.parse((await ctx.run("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", src], { signal, timeoutMs: 60_000 })).stdout) as {
    format?: { duration?: string };
    streams?: { codec_type?: string; disposition?: { attached_pic?: number } }[];
  };
  const durationSec = Number(out.format?.duration ?? 0);
  const hasAudio = (out.streams ?? []).some((s) => s.codec_type === "audio");
  const hasVideo = (out.streams ?? []).some((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  if (!hasAudio && !hasVideo) throw new Error("Weder Ton- noch Bildspur gefunden.");
  if (durationSec > job.limits.maxDurationSec) throw new Error(`Zu lang (${formatTimestamp(durationSec * 1000)}) — erlaubt sind ${formatTimestamp(job.limits.maxDurationSec * 1000)}.`);
  await ctx.writeJson(job.id, "probe.json", { durationSec, hasAudio, hasVideo } satisfies Probe);
  ctx.patch(job.id, (j) => ({ ...j, durationSec: Math.round(durationSec) }));
  return { detail: `${formatTimestamp(durationSec * 1000)} · ${[hasVideo && "Bild", hasAudio && "Ton"].filter(Boolean).join(" + ")}`, via: "ffprobe" };
}

export async function audioStep(ctx: MediaStepCtx, job: MediaJob, signal: AbortSignal): Promise<StepOutcome> {
  const dir = ctx.jobDir(job.id);
  const meta = (await ctx.readJson<FetchMeta>(job.id, "meta.json"))!;
  const probe = (await ctx.readJson<Probe>(job.id, "probe.json"))!;
  if (meta.subtitles && ctx.io.existsSync(join(dir, "subs.vtt"))) {
    const segments = parseVtt(await ctx.io.readFileUtf8(join(dir, "subs.vtt")));
    if (segments.length) {
      await ctx.writeJson(job.id, "transcript.json", { segments, via: meta.subtitles, language: meta.language } satisfies StoredTranscript);
      return { detail: `${segments.length} Zeilen aus den ${meta.subtitles} des Anbieters`, via: meta.subtitles };
    }
  }
  if (!probe.hasAudio) {
    await ctx.writeJson(job.id, "transcript.json", { segments: [], via: null, language: null } satisfies StoredTranscript);
    return { detail: "Keine Tonspur.", skipped: true };
  }
  const src = await ctx.source(dir);
  const chunks = join(dir, "chunks");
  await ctx.io.rm(chunks, { recursive: true, force: true });
  await ctx.io.mkdir(chunks, { recursive: true });
  const gemini = job.allowCloud ? ctx.opts.gemini?.() : undefined;
  if (ctx.opts.stt) {
    await ctx.run("ffmpeg", ["-loglevel", "error", "-y", "-i", src, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-f", "segment", "-segment_time", String(CHUNK_SEC), join(chunks, "c_%03d.wav")], { signal, timeoutMs: 20 * 60_000 });
    const files = (await ctx.io.readdir(chunks)).filter((f) => f.endsWith(".wav")).sort();
    const segments: TranscriptSegment[] = [];
    let language: string | null = null;
    if (!/^https?:\/\/(127\.|localhost)/.test(ctx.opts.stt.url)) ctx.egress(job.id, "audio", ctx.opts.stt.url, true);
    for (const [i, f] of files.entries()) {
      const out = await whisperSegments(ctx.opts.stt, await ctx.io.readFileBytes(join(chunks, f)), job.language === "auto" ? (language ?? "auto") : job.language, i * CHUNK_SEC * 1000, signal);
      segments.push(...out.segments);
      language ??= out.language;
      ctx.progress(job.id, "audio", (i + 1) / files.length, `${segments.length} Sätze · ${i + 1}/${files.length} Abschnitte`);
    }
    await ctx.writeJson(job.id, "transcript.json", { segments, via: "whisper.cpp (lokal)", language } satisfies StoredTranscript);
    return { detail: `${segments.length} Sätze${language ? ` · Sprache ${language}` : ""}`, via: "whisper.cpp (lokal)" };
  }
  if (gemini) {
    await ctx.run("ffmpeg", ["-loglevel", "error", "-y", "-i", src, "-vn", "-ac", "1", "-c:a", "libopus", "-b:a", "32k", "-f", "segment", "-segment_time", "1200", join(chunks, "c_%03d.ogg")], { signal, timeoutMs: 20 * 60_000 });
    const files = (await ctx.io.readdir(chunks)).filter((f) => f.endsWith(".ogg")).sort();
    ctx.egress(job.id, "audio", GEMINI_HOST, false);
    const segments: TranscriptSegment[] = [];
    for (const [i, f] of files.entries()) {
      segments.push(...(await transcribeGemini(gemini, await ctx.io.readFileBytes(join(chunks, f)), i * 1200 * 1000, signal)));
      ctx.progress(job.id, "audio", (i + 1) / files.length);
    }
    await ctx.writeJson(job.id, "transcript.json", { segments, via: `Gemini (${gemini.model})`, language: job.language === "auto" ? null : job.language } satisfies StoredTranscript);
    return { detail: `${segments.length} Sätze`, via: `Gemini (${gemini.model})` };
  }
  await ctx.writeJson(job.id, "transcript.json", { segments: [], via: null, language: null } satisfies StoredTranscript);
  return { detail: "Keine Spracherkennung: stt in hub.config.json eintragen oder Cloud (Gemini) für diesen Job erlauben.", skipped: true };
}

export async function framesStep(ctx: MediaStepCtx, job: MediaJob, signal: AbortSignal): Promise<StepOutcome> {
  const dir = ctx.jobDir(job.id);
  const probe = (await ctx.readJson<Probe>(job.id, "probe.json"))!;
  if (!probe.hasVideo) {
    await ctx.writeJson(job.id, "frames.json", []);
    return { detail: "Keine Bildspur.", skipped: true };
  }
  const src = await ctx.source(dir);
  const cand = join(dir, "candidates");
  await ctx.io.rm(cand, { recursive: true, force: true });
  await ctx.io.mkdir(cand, { recursive: true });
  const interval = Math.max(15, Math.ceil(probe.durationSec / job.limits.maxFrames));
  const times: number[] = [];
  await ctx.run(
    "ffmpeg",
    ["-hide_banner", "-y", "-i", src, "-an", "-vf", `select='eq(n\\,0)+gt(scene\\,0.08)*gte(t-prev_selected_t\\,2)+gte(t-prev_selected_t\\,${interval})',scale='min(1280\\,iw)':-2,showinfo`, "-fps_mode", "vfr", "-q:v", "3", join(cand, "c_%04d.jpg")],
    {
      signal,
      timeoutMs: 30 * 60_000,
      onLine: (line) => {
        const m = /Parsed_showinfo.*\bpts_time:\s*([\d.]+)/.exec(line);
        if (m) {
          times.push(Number(m[1]) * 1000);
          if (probe.durationSec > 0) ctx.progress(job.id, "frames", Number(m[1]) / probe.durationSec);
        }
      },
    },
  );
  const files = (await ctx.io.readdir(cand)).filter((f) => f.endsWith(".jpg")).sort();
  const candidates: { atMs: number; hash: bigint; file: string }[] = [];
  for (const [i, f] of files.entries()) {
    const px = await ctx.run("ffmpeg", ["-loglevel", "error", "-i", join(cand, f), "-vf", "scale=9:8,format=gray", "-f", "rawvideo", "-"], { signal, timeoutMs: 30_000, binary: true });
    candidates.push({ atMs: Math.round(times[i] ?? 0), hash: dHash(new Uint8Array(px.bytes ?? [])), file: f });
  }
  const kept = pickFrames(candidates, job.limits.maxFrames);
  const framesDir = join(dir, "frames");
  await ctx.io.rm(framesDir, { recursive: true, force: true });
  await ctx.io.mkdir(framesDir, { recursive: true });
  const frames: Pick<KeyFrame, "index" | "atMs" | "file">[] = [];
  for (const [i, c] of kept.entries()) {
    const file = `frame_${String(i + 1).padStart(4, "0")}.jpg`;
    await ctx.io.rename(join(cand, c.file), join(framesDir, file));
    frames.push({ index: i + 1, atMs: c.atMs, file });
  }
  await ctx.io.rm(cand, { recursive: true, force: true });
  await ctx.writeJson(job.id, "frames.json", frames);
  return { detail: `${frames.length} Schlüsselbilder aus ${files.length} Kandidaten (Szenenwechsel, Duplikate entfernt)`, via: "ffmpeg" };
}

