import { join } from "node:path";
import {
  formatTimestamp,
  mediaResultMarkdown,
  type KeyFrame,
  type MediaJob,
  type MediaResult,
} from "@ancientvoid/contracts";
import { chatJson, describeFrameGemini, describeFrameOpenAi, GEMINI_HOST, geminiJson, type FrameReading } from "./models.ts";
import { cleanChapters, compactSegments, timeChapters } from "./timeline.ts";
import { cleanOcr } from "./jobs-options.ts";
import type { FetchMeta, MediaStepCtx, Probe, StepOutcome, StoredTranscript } from "./jobs-pipeline-types.ts";

/**
 * EPIC-P112 T112.25: vision/merge/summarize — I/O nur über MediaIo.
 */

const SUMMARY_PART_CHARS = 40_000;

const SUMMARY_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    keyPoints: { type: "array", items: { type: "string" }, maxItems: 8 },
    chapters: {
      type: "array",
      maxItems: 12,
      items: { type: "object", properties: { start: { type: "string" }, title: { type: "string" }, summary: { type: "string" } }, required: ["start", "title", "summary"] },
    },
  },
  required: ["summary", "keyPoints", "chapters"],
};

const SYSTEM = "Du fasst Videos für Entwickler zusammen. Nutze nur, was im Material steht; erfinde nichts. Antworte auf Deutsch und nur mit JSON.";

export async function visionStep(ctx: MediaStepCtx, job: MediaJob, signal: AbortSignal): Promise<StepOutcome> {
  const frames = (await ctx.readJson<Pick<KeyFrame, "index" | "atMs" | "file">[]>(job.id, "frames.json")) ?? [];
  if (frames.length === 0) {
    await ctx.writeJson(job.id, "vision.json", []);
    return { detail: "Keine Schlüsselbilder.", skipped: true };
  }
  const gemini = job.allowCloud ? ctx.opts.gemini?.() : undefined;
  const model = ctx.opts.vision ? { kind: "local" as const, cfg: ctx.opts.vision } : gemini ? { kind: "gemini" as const, cfg: gemini } : null;
  if (model?.kind === "local") ctx.egress(job.id, "vision", ctx.opts.vision!.url, true);
  if (model?.kind === "gemini") ctx.egress(job.id, "vision", GEMINI_HOST, false);
  const tesseract = await ctx.run("tesseract", ["--version"], { timeoutMs: 10_000 }).then(() => true, () => false);
  const out: Pick<KeyFrame, "index" | "description" | "ocr" | "via">[] = [];
  let failures = 0;
  // BUG-0436: der Grund der letzten fehlgeschlagenen Beschreibung — eine Zahl allein sagt nicht, ob der Dienst weg oder belegt war.
  let letzterGrund: string | null = null;
  for (const [i, f] of frames.entries()) {
    const path = join(ctx.jobDir(job.id), "frames", f.file);
    let ocr: string | null = null;
    if (tesseract) {
      const args = [path, "stdout", "-l", "deu+eng", ...(ctx.opts.tessdataDir ? ["--tessdata-dir", ctx.opts.tessdataDir] : [])];
      ocr = cleanOcr((await ctx.run("tesseract", args, { signal, timeoutMs: 60_000 }).catch(() => ctx.run("tesseract", [path, "stdout"], { signal, timeoutMs: 60_000 }).catch(() => ({ stdout: "" })))).stdout);
    }
    let reading: FrameReading = { description: null, text: null };
    if (model) {
      try {
        const jpeg = await ctx.io.readFileBytes(path);
        reading = model.kind === "local" ? await describeFrameOpenAi(model.cfg, jpeg, signal) : await describeFrameGemini(model.cfg, jpeg, signal);
      } catch (err) {
        if (signal.aborted) throw err;
        failures++;
        letzterGrund = err instanceof Error ? err.message : String(err);
      }
    }
    const via = [ocr ? "tesseract" : null, reading.description ? (model?.kind === "local" ? `${ctx.opts.vision!.model} (lokal)` : `Gemini (${gemini?.model})`) : null].filter(Boolean).join(" + ") || null;
    out.push({ index: f.index, description: reading.description, ocr: ocr ?? cleanOcr(reading.text), via });
    ctx.progress(job.id, "vision", (i + 1) / frames.length);
  }
  await ctx.writeJson(job.id, "vision.json", out);
  const described = out.filter((o) => o.description).length;
  const read = out.filter((o) => o.ocr).length;
  const why = model ? (failures ? ` · ${failures} Beschreibungen fehlgeschlagen${letzterGrund ? ` (${letzterGrund})` : ""}` : "") : " · keine Bildbeschreibung (kein lokales Bildmodell; Cloud nicht erlaubt oder kein Gemini-Schlüssel)";
  return { detail: `${read} mit Text, ${described} beschrieben${why}`, via: out.find((o) => o.via)?.via ?? (tesseract ? "tesseract" : null) };
}

export async function mergeStep(ctx: MediaStepCtx, job: MediaJob): Promise<StepOutcome> {
  const meta = (await ctx.readJson<FetchMeta>(job.id, "meta.json"))!;
  const probe = (await ctx.readJson<Probe>(job.id, "probe.json"))!;
  const transcript = (await ctx.readJson<StoredTranscript>(job.id, "transcript.json")) ?? { segments: [], via: null, language: null };
  const frames = (await ctx.readJson<Pick<KeyFrame, "index" | "atMs" | "file">[]>(job.id, "frames.json")) ?? [];
  const vision = (await ctx.readJson<Pick<KeyFrame, "index" | "description" | "ocr" | "via">[]>(job.id, "vision.json")) ?? [];
  const notes: string[] = [];
  for (const s of ["audio", "frames", "vision"] as const) {
    const st = ctx.get(job.id)!.steps[s];
    if ((st.status === "skipped" || st.status === "failed") && st.detail) notes.push(`${s === "audio" ? "Transkript" : s === "frames" ? "Schlüsselbilder" : "Bilder"}: ${st.detail}`);
  }
  const result: MediaResult = {
    jobId: job.id,
    title: meta.title ?? job.source.name ?? "Video",
    url: meta.url,
    durationSec: Math.round(probe.durationSec),
    language: transcript.language ?? meta.language,
    transcriptVia: transcript.via,
    transcript: compactSegments(transcript.segments),
    frames: frames.map((f) => {
      const v = vision.find((x) => x.index === f.index);
      return { ...f, description: v?.description ?? null, ocr: v?.ocr ?? null, via: v?.via ?? null };
    }),
    chapters: [],
    summary: null,
    keyPoints: [],
    summaryVia: null,
    notes,
  };
  await ctx.writeJson(job.id, "timeline.json", result);
  return { detail: `${result.transcript.length} Abschnitte Text, ${result.frames.length} Bilder`, via: "lokal" };
}

function material(r: MediaResult): string {
  const lines = [
    ...r.transcript.map((s) => ({ at: s.startMs, text: `[${formatTimestamp(s.startMs)}] ${s.text}` })),
    ...r.frames.filter((f) => f.ocr || f.description).map((f) => ({ at: f.atMs, text: `[${formatTimestamp(f.atMs)}] (Bild) ${[f.description, f.ocr ? `Text: ${f.ocr.replace(/\s+/g, " ").slice(0, 300)}` : null].filter(Boolean).join(" — ")}` })),
  ];
  return lines
    .sort((a, b) => a.at - b.at)
    .map((l) => l.text)
    .join("\n");
}

async function finish(ctx: MediaStepCtx, job: MediaJob, r: MediaResult): Promise<void> {
  await ctx.writeJson(job.id, "result.json", r);
  const md = mediaResultMarkdown(r, (file) => join(ctx.jobDir(job.id), "frames", file));
  await ctx.io.writeFile(join(ctx.jobDir(job.id), "result.md"), md, { mode: 0o600 });
  const safe = r.title.replace(/\.(mp4|webm|mkv|mov|avi|m4v|m4a|mp3|wav|ogg|opus|flac)$/i, "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 80) || "video";
  const attachment = await ctx.opts.attachments.save(new TextEncoder().encode(md), `${safe}.video.md`, "text/markdown");
  ctx.patch(job.id, (j) => ({ ...j, resultAttachmentId: attachment.id }));
}

export async function summarizeStep(ctx: MediaStepCtx, job: MediaJob, signal: AbortSignal): Promise<StepOutcome> {
  const r = (await ctx.readJson<MediaResult>(job.id, "timeline.json"))!;
  const text = material(r);
  const gemini = job.allowCloud ? ctx.opts.gemini?.() : undefined;
  const durationMs = r.durationSec * 1000;
  let outcome: StepOutcome;
  if (!text.trim()) {
    r.notes.push("Zusammenfassung: nichts zum Zusammenfassen (weder Sprache noch Text im Bild).");
    outcome = { detail: "Nichts zum Zusammenfassen.", skipped: true };
  } else if (!ctx.opts.summaryModel && !gemini) {
    r.chapters = timeChapters(r.transcript, durationMs);
    r.notes.push("Zusammenfassung: kein lokales Modell konfiguriert (assistant.model) und Cloud nicht erlaubt — Kapitel nur nach Zeit.");
    outcome = { detail: "Kein Modell — Kapitel nach Zeit.", skipped: true };
  } else {
    const ask = async <T>(prompt: string, schema: object, maxTokens: number): Promise<T> =>
      ctx.opts.summaryModel ? chatJson<T>(ctx.opts.summaryModel, SYSTEM, prompt, schema, maxTokens, signal) : geminiJson<T>(gemini!, `${SYSTEM}\n\n${prompt}`, signal);
    const via = ctx.opts.summaryModel ? `${ctx.opts.summaryModel.model} (lokal)` : `Gemini (${gemini!.model})`;
    if (ctx.opts.summaryModel) ctx.egress(job.id, "summarize", ctx.opts.summaryModel.url, true);
    else ctx.egress(job.id, "summarize", GEMINI_HOST, false);
    const head = `Titel: ${r.title}\nDauer: ${formatTimestamp(durationMs)}\n`;
    const maxChapters = Math.max(2, Math.min(12, Math.ceil((durationMs / 60_000) * 1.5)));
    const want = `Erstelle JSON: {"summary": "3–6 Sätze", "keyPoints": ["3–8 Kernaussagen"], "chapters": [{"start": "m:ss (eine Zeitmarke aus dem Material)", "title": "höchstens 8 Wörter", "summary": "1–2 Sätze"}]} mit 2–${maxChapters} Kapiteln in zeitlicher Reihenfolge, je ein Kapitel pro Themenwechsel.`;
    try {
      let answer: { summary?: string; keyPoints?: unknown[]; chapters?: { start?: unknown; title?: unknown; summary?: unknown }[] };
      if (text.length <= SUMMARY_PART_CHARS) {
        answer = await ask(`${head}Material (Zeitmarken [m:ss] ab Videobeginn, „(Bild)“ = Schlüsselbild):\n${text}\n\n${want}`, SUMMARY_SCHEMA, 2500);
      } else {
        const parts: string[] = [];
        let cur = "";
        for (const line of text.split("\n")) {
          if (cur.length + line.length > SUMMARY_PART_CHARS && cur) {
            parts.push(cur);
            cur = "";
          }
          cur += `${line}\n`;
        }
        if (cur) parts.push(cur);
        const partials: { summary?: string; chapters?: { start?: unknown; title?: unknown; summary?: unknown }[] }[] = [];
        for (const [i, p] of parts.entries()) {
          partials.push(await ask(`${head}Teil ${i + 1} von ${parts.length}:\n${p}\n\nErstelle JSON: {"summary": "2–4 Sätze zu diesem Teil", "keyPoints": [], "chapters": [1–4 Kapitel wie {"start": "m:ss", "title": "...", "summary": "..."}]}.`, SUMMARY_SCHEMA, 1500));
          ctx.progress(job.id, "summarize", (i + 1) / (parts.length + 1));
        }
        const overall = await ask<{ summary?: string; keyPoints?: unknown[] }>(`${head}Zusammenfassungen der Teile:\n${partials.map((p, i) => `Teil ${i + 1}: ${p.summary ?? ""}`).join("\n")}\n\nErstelle JSON: {"summary": "3–6 Sätze zum ganzen Video", "keyPoints": ["3–8 Kernaussagen"], "chapters": []}.`, SUMMARY_SCHEMA, 1500);
        answer = { ...overall, chapters: partials.flatMap((p) => p.chapters ?? []) };
      }
      r.summary = typeof answer.summary === "string" && answer.summary.trim() ? answer.summary.trim() : null;
      r.keyPoints = (answer.keyPoints ?? []).filter((k): k is string => typeof k === "string" && k.trim().length > 0).slice(0, 8);
      r.chapters = cleanChapters(answer.chapters ?? [], durationMs);
      if (r.chapters.length === 0) r.chapters = timeChapters(r.transcript, durationMs);
      r.summaryVia = via;
      outcome = { detail: `${r.chapters.length} Kapitel, ${r.keyPoints.length} Kernaussagen`, via };
    } catch (err) {
      if (signal.aborted) throw err;
      r.chapters = timeChapters(r.transcript, durationMs);
      const message = err instanceof Error ? err.message : String(err);
      r.notes.push(`Zusammenfassung fehlgeschlagen (${message.slice(0, 120)}) — Kapitel nur nach Zeit.`);
      await finish(ctx, job, r);
      throw new Error(`${message.slice(0, 200)} — Ergebnis ohne Zusammenfassung gespeichert.`, { cause: err });
    }
  }
  await finish(ctx, job, r);
  return outcome;
}

