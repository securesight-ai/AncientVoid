import { extname, join } from "node:path";
import {
  DEFAULT_MEDIA_LIMITS,
  MEDIA_STEPS,
  freshSteps,
  type MediaEgress,
  type MediaJob,
  type MediaJobRequest,
  type MediaLimits,
  type MediaResult,
  type MediaStep,
} from "@ancientvoid/contracts";
import { mediaIo } from "./io-defaults.ts";
import type { MediaDb, MediaIo } from "./ports.ts";
import { type MediaJobsOptions } from "./jobs-options.ts";
import {
  audioStep,
  fetchStep,
  framesStep,
  hostOf,
  mergeStep,
  probeStep,
  summarizeStep,
  visionStep,
  type MediaStepCtx,
  type StepOutcome,
} from "./jobs-pipeline.ts";
import { checkMediaUrl, type ToolRunner } from "./tools.ts";

export type { MediaJobsOptions } from "./jobs-options.ts";
export { cleanOcr } from "./jobs-options.ts";

/**
 * EPIC-P10.5 (ADR-0030): media jobs. One job at a time; every step writes
 * its result into `<dir>/<id>/` and the job record says which steps are
 * done — after a restart the job continues at the first unfinished step
 * (AC-P10.5-3). The raw video is deleted when the job ends; transcript,
 * key frames and the result stay (AC-P10.5-4).
 * EPIC-P112 T112.25: I/O hinter MediaIo; Schritte in jobs-pipeline.ts.
 */

function now(): string {
  return new Date().toISOString();
}

export class MediaJobs {
  private readonly db: MediaDb;
  private readonly opts: MediaJobsOptions;
  private readonly io: MediaIo;
  private readonly run: ToolRunner;
  private readonly limits: MediaLimits;
  private readonly queue: string[] = [];
  private readonly controllers = new Map<string, AbortController>();
  private worker: Promise<void> | null = null;

  constructor(db: MediaDb, opts: MediaJobsOptions) {
    this.db = db;
    this.opts = opts;
    this.io = opts.io ?? mediaIo();
    this.run = opts.run ?? ((cmd, args, o) => this.io.runTool(cmd, args, o));
    this.limits = { ...DEFAULT_MEDIA_LIMITS, ...opts.limits };
  }

  private stepCtx(): MediaStepCtx {
    return {
      io: this.io,
      opts: this.opts,
      run: this.run,
      jobDir: (id) => this.jobDir(id),
      get: (id) => this.get(id),
      patch: (id, fn) => this.patch(id, fn),
      egress: (id, step, url, own) => this.egress(id, step, url, own),
      progress: (id, step, progress, detail) => this.progress(id, step, progress, detail),
      source: (dir) => this.source(dir),
      readJson: (id, name) => this.readJson(id, name),
      writeJson: (id, name, value) => this.writeJson(id, name, value),
    };
  }

  jobDir(id: string): string {
    return join(this.opts.dir, id);
  }

  framePath(id: string, file: string): string | null {
    return /^frame_\d{4}\.jpg$/.test(file) ? join(this.jobDir(id), "frames", file) : null;
  }

  get(id: string): MediaJob | undefined {
    const row = this.db.prepare("SELECT state FROM media_jobs WHERE id = ?").get(id) as { state: string } | undefined;
    return row ? (JSON.parse(row.state) as MediaJob) : undefined;
  }

  list(limit = 50): MediaJob[] {
    return (this.db.prepare("SELECT state FROM media_jobs ORDER BY created_at DESC LIMIT ?").all(limit) as { state: string }[]).map((r) => JSON.parse(r.state) as MediaJob);
  }

  async result(id: string): Promise<MediaResult | null> {
    return this.io
      .readFileUtf8(join(this.jobDir(id), "result.json"))
      .then((t) => JSON.parse(t) as MediaResult)
      .catch(() => null);
  }

  /** A link or an existing attachment. Throws in words when the request can't run. */
  async create(req: MediaJobRequest): Promise<MediaJob> {
    if (req.url) {
      const bad = checkMediaUrl(req.url, this.io);
      if (bad) throw new Error(bad);
    }
    let name: string | null = null;
    if (req.attachmentId) {
      const a = this.opts.attachments.get(req.attachmentId);
      if (!a) throw new Error("Anhang unbekannt — bitte erneut hochladen.");
      if (a.kind !== "video" && a.kind !== "audio") throw new Error("Der Anhang ist kein Video und keine Tonaufnahme.");
      name = a.name;
    }
    const job = this.newJob({ kind: req.url ? "url" : "file", url: req.url ?? null, attachmentId: req.attachmentId ?? null, name }, req);
    await this.io.mkdir(this.jobDir(job.id), { recursive: true, mode: 0o700 });
    if (req.attachmentId) await this.io.copyFile(this.opts.attachments.pathOf(req.attachmentId), join(this.jobDir(job.id), `source${extname(name ?? "") || ".bin"}`));
    this.insert(job);
    this.enqueue(job.id);
    return job;
  }

  /** An uploaded file (already on disk, e.g. streamed by the route) becomes the job's source. */
  async createFromFile(file: string, name: string, req: Pick<MediaJobRequest, "allowCloud" | "language">): Promise<MediaJob> {
    const job = this.newJob({ kind: "file", url: null, attachmentId: null, name }, { allowCloud: req.allowCloud, language: req.language });
    await this.io.mkdir(this.jobDir(job.id), { recursive: true, mode: 0o700 });
    await this.io.rename(file, join(this.jobDir(job.id), `source${extname(name).toLowerCase().replace(/[^.a-z0-9]/g, "") || ".bin"}`));
    this.insert(job);
    this.enqueue(job.id);
    return job;
  }

  /** Where an upload is streamed to before it becomes a job. */
  async uploadTarget(): Promise<string> {
    await this.io.mkdir(join(this.opts.dir, "uploads"), { recursive: true, mode: 0o700 });
    return join(this.opts.dir, "uploads", this.io.randomHex(8));
  }

  get maxBytes(): number {
    return this.limits.maxBytes;
  }

  cancel(id: string): MediaJob | undefined {
    const job = this.get(id);
    if (!job) return undefined;
    if (job.status === "queued" || job.status === "running") {
      this.controllers.get(id)?.abort();
      const i = this.queue.indexOf(id);
      if (i >= 0) this.queue.splice(i, 1);
      const steps = { ...job.steps };
      for (const s of MEDIA_STEPS) if (steps[s].status === "running") steps[s] = { ...steps[s], status: "failed", detail: "abgebrochen", finishedAt: now() };
      this.save({ ...job, steps, status: "cancelled", finishedAt: now(), error: "Abgebrochen." });
      if (!this.controllers.has(id)) void this.cleanup(id);
    }
    return this.get(id);
  }

  async remove(id: string): Promise<boolean> {
    const job = this.get(id);
    if (!job) return false;
    if (job.status === "running" || job.status === "queued") this.cancel(id);
    await this.worker?.catch(() => undefined);
    this.db.prepare("DELETE FROM media_jobs WHERE id = ?").run(id);
    await this.io.rm(this.jobDir(id), { recursive: true, force: true });
    return true;
  }

  /** After a restart: unfinished jobs continue at their first unfinished step. */
  resume(): number {
    const open = (this.db.prepare("SELECT state FROM media_jobs ORDER BY created_at").all() as { state: string }[]).map((r) => JSON.parse(r.state) as MediaJob).filter((j) => j.status === "queued" || j.status === "running");
    for (const job of open) {
      const steps = { ...job.steps };
      for (const s of MEDIA_STEPS) if (steps[s].status === "running") steps[s] = { ...steps[s], status: "pending", detail: "nach Neustart fortgesetzt", progress: null };
      this.save({ ...job, steps, status: "queued" });
      this.enqueue(job.id);
    }
    return open.length;
  }

  /** Tests: wait until the queue is empty. */
  async idle(): Promise<void> {
    while (this.worker) await this.worker;
  }

  private newJob(source: MediaJob["source"], req: Pick<MediaJobRequest, "allowCloud" | "language">): MediaJob {
    return {
      id: `m_${this.io.randomHex(6)}`,
      source,
      title: source.name,
      durationSec: null,
      status: "queued",
      steps: freshSteps(),
      allowCloud: req.allowCloud,
      language: req.language,
      limits: this.limits,
      egress: [],
      createdAt: now(),
      finishedAt: null,
      error: null,
      resultAttachmentId: null,
    };
  }

  private insert(job: MediaJob): void {
    this.db.prepare("INSERT INTO media_jobs (id, created_at, state) VALUES (?, ?, ?)").run(job.id, job.createdAt, JSON.stringify(job));
  }

  private save(job: MediaJob): void {
    this.db.prepare("UPDATE media_jobs SET state = ? WHERE id = ?").run(JSON.stringify(job), job.id);
  }

  private patch(id: string, fn: (job: MediaJob) => MediaJob): MediaJob {
    const next = fn(this.get(id)!);
    this.save(next);
    return next;
  }

  private enqueue(id: string): void {
    if (!this.queue.includes(id)) this.queue.push(id);
    if (!this.worker) {
      this.worker = (async () => {
        while (this.queue.length) {
          const next = this.queue.shift()!;
          await this.process(next).catch((err: unknown) => this.opts.log?.("media job crashed", { id: next, error: String(err) }));
        }
      })().finally(() => {
        this.worker = null;
      });
    }
  }

  private egress(id: string, step: MediaStep, url: string, own: boolean): void {
    const service = url.includes("://") ? hostOf(url) : url;
    this.patch(id, (j) => (j.egress.some((e) => e.step === step && e.service === service) ? j : { ...j, egress: [...j.egress, { step, service, own, at: now() } as MediaEgress] }));
  }

  private progress(id: string, step: MediaStep, progress: number, detail?: string): void {
    this.patch(id, (j) => ({ ...j, steps: { ...j.steps, [step]: { ...j.steps[step], progress: Math.max(0, Math.min(1, progress)), ...(detail ? { detail } : {}) } } }));
  }

  private async process(id: string): Promise<void> {
    const job = this.get(id);
    if (!job || job.status === "cancelled") return;
    const controller = new AbortController();
    this.controllers.set(id, controller);
    const signal = controller.signal;
    this.patch(id, (j) => ({ ...j, status: "running" }));
    const ctx = this.stepCtx();
    const steps: [MediaStep, (j: MediaJob) => Promise<StepOutcome>, boolean][] = [
      ["fetch", (j) => fetchStep(ctx, j, signal), true],
      ["probe", (j) => probeStep(ctx, j, signal), true],
      ["audio", (j) => audioStep(ctx, j, signal), false],
      ["frames", (j) => framesStep(ctx, j, signal), false],
      ["vision", (j) => visionStep(ctx, j, signal), false],
      ["merge", (j) => mergeStep(ctx, j), true],
      ["summarize", (j) => summarizeStep(ctx, j, signal), false],
    ];
    try {
      for (const [step, fn, fatal] of steps) {
        const current = this.get(id)!;
        if (current.status === "cancelled") return;
        if (current.steps[step].status === "done" || current.steps[step].status === "skipped") continue;
        this.patch(id, (j) => ({ ...j, steps: { ...j.steps, [step]: { status: "running", startedAt: now(), finishedAt: null, detail: j.steps[step].detail, via: null, progress: null } } }));
        try {
          const out = await fn(this.get(id)!);
          this.patch(id, (j) => ({ ...j, steps: { ...j.steps, [step]: { ...j.steps[step], status: out.skipped ? "skipped" : "done", finishedAt: now(), detail: out.detail, via: out.via ?? null, progress: out.skipped ? null : 1 } } }));
        } catch (err) {
          if (signal.aborted) return;
          const message = err instanceof Error ? err.message : String(err);
          this.patch(id, (j) => ({ ...j, steps: { ...j.steps, [step]: { ...j.steps[step], status: "failed", finishedAt: now(), detail: message.slice(0, 400) } } }));
          if (fatal) {
            this.patch(id, (j) => ({ ...j, status: "failed", finishedAt: now(), error: message.slice(0, 400) }));
            return;
          }
        }
      }
      this.patch(id, (j) => ({ ...j, status: "done", finishedAt: now() }));
    } finally {
      this.controllers.delete(id);
      await this.cleanup(id);
    }
  }

  /** AC-P10.5-4: the raw video and audio go; transcript, frames and result stay. */
  private async cleanup(id: string): Promise<void> {
    if (this.opts.keepSource) return;
    const dir = this.jobDir(id);
    const files = await this.io.readdir(dir).catch(() => [] as string[]);
    for (const f of files) if (/^source\.|^subs\.|\.part$|\.ytdl$/.test(f)) await this.io.rm(join(dir, f), { force: true });
    await this.io.rm(join(dir, "chunks"), { recursive: true, force: true });
    await this.io.rm(join(dir, "candidates"), { recursive: true, force: true });
  }

  private async source(dir: string): Promise<string> {
    const f = (await this.io.readdir(dir)).find((n) => n.startsWith("source.") && !n.endsWith(".part") && !n.endsWith(".ytdl"));
    if (!f) throw new Error("Quelldatei fehlt (schon gelöscht?) — Job bitte neu starten.");
    return join(dir, f);
  }

  private async readJson<T>(id: string, name: string): Promise<T | null> {
    return this.io
      .readFileUtf8(join(this.jobDir(id), name))
      .then((t) => JSON.parse(t) as T)
      .catch(() => null);
  }

  private async writeJson(id: string, name: string, value: unknown): Promise<void> {
    await this.io.writeFile(join(this.jobDir(id), name), JSON.stringify(value, null, 1), { mode: 0o600 });
  }
}
