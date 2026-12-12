import type { PentestJobSummary, PentestScanJob, PentestScanRequest, ScanBackendResponse, ScanTool } from "@ancientvoid/contracts";
import { SCAN_EVENT_MAX_BYTES, SCAN_OUTPUT_MAX_CHARS, SCAN_RISKY_TOOLS } from "@ancientvoid/contracts";
import { ScanBackendError } from "./backend.ts";
import type { ScanJournal } from "./journal.ts";
import type { ScanIo } from "./ports.ts";
import type { ScanBackendEntry } from "./service-backends.ts";
import type { ScanServiceConfig, ScanServiceDeps } from "./service-types.ts";

type ScanCall<T> = ({ ok: true } & T) | { ok: false; error: string };
type ScanToolName = ScanTool;

export interface ScanRunCtx {
  config: ScanServiceConfig;
  deps: ScanServiceDeps & { io: ScanIo };
  journal: ScanJournal;
  backends: ScanBackendEntry[];
  statusDetail: string | null;
  llmProfileFor(decl: ScanBackendEntry["decl"]): string | null;
  now(): string;
}

/** D5: gescannt wird nur, was auf der Allowliste steht — sonst sichtbarer Abbruch. */
export function refuseOffList(target: string, entry: ScanBackendEntry | null, fallbackTargets: ScanServiceConfig["targets"]): string | null {
  const Liste = entry ? entry.decl.targets : fallbackTargets;
  if (Liste.length === 0 || Liste.some((t) => t.target === target)) return null;
  return `Ziel „${target}" steht nicht auf der Allowliste${entry ? ` von ${entry.decl.label}` : ""} (D5) — scannen tue ich nur, was dort steht.`;
}

function isRisky(tool: ScanToolName, tools: ScanServiceConfig["tools"]): boolean {
  const decl = tools.find((t) => t.tool === tool);
  return decl ? decl.risky || (SCAN_RISKY_TOOLS as readonly string[]).includes(tool) : (SCAN_RISKY_TOOLS as readonly string[]).includes(tool);
}

/** Die Weiche (P93): ausdrückliche Wahl, sonst das Backend, das Profil und Ziel bedient. */
export function pickBackend(backends: ScanBackendEntry[], request: PentestScanRequest): ScanBackendEntry | null {
  const like = backends.filter((b) => b.decl.enabled !== false);
  if (request.backend) return like.find((b) => b.decl.id === request.backend) ?? null;
  return like.find((b) => b.decl.profiles.includes(request.profile) && b.decl.targets.some((t) => t.target === request.target))
    ?? like.find((b) => b.decl.profiles.includes(request.profile))
    ?? null;
}

/** Prüft die Vorgaben, nimmt den Job an und schreibt ihn als laufend ins Journal. */
export async function beginJob(
  ctx: ScanRunCtx,
  request: PentestScanRequest,
  approvalId: string | null,
): Promise<ScanCall<{ entry: ScanBackendEntry; job: PentestScanJob }>> {
  const entry = pickBackend(ctx.backends, request);
  if (!entry) {
    if (request.backend) return { ok: false, error: `Kein Backend „${request.backend}" — die Liste oben nennt die.` };
    return { ok: false, error: ctx.statusDetail ?? "Kein Backend angebunden." };
  }
  const refused = refuseOffList(request.target, entry, ctx.config.targets);
  if (refused) return { ok: false, error: refused };
  if (isRisky(request.tool, ctx.config.tools) && !approvalId) {
    return { ok: false, error: `Tool ${request.tool} ist als riskant deklariert — es läuft nur über die Freigabe (D4).` };
  }

  const job: PentestScanJob = {
    id: ctx.deps.io.randomUUID(),
    target: request.target,
    profile: request.profile,
    tool: request.tool,
    backend: entry.decl.label,
    state: "queued",
    sourceRef: null,
    approvalId,
    createdAt: ctx.now(),
    startedAt: null,
    finishedAt: null,
    error: null,
    summary: null,
    blob: null,
  };
  await ctx.journal.append(job);
  job.state = "running";
  job.startedAt = ctx.now();
  await ctx.journal.append(job);
  return { ok: true, entry, job };
}

/** Führt den angenommenen Job zu Ende — Ergebnis ins Journal, Detail Sichtbar über detail(). */
export async function executeJob(
  ctx: ScanRunCtx,
  entry: ScanBackendEntry,
  job: PentestScanJob,
  request: PentestScanRequest,
): Promise<ScanCall<{ job: PentestScanJob }>> {
  let response;
  try {
    response = await entry.backend.scan(request.target, request.profile, AbortSignal.timeout(leine(job, entry, ctx.config.timeoutMs)), {
      llmProfile: ctx.llmProfileFor(entry.decl),
      goal: request.goal ?? null,
      onSourceRef: async (ref: string) => {
        job.sourceRef = ref;
        await ctx.journal.append(job);
      },
    });
  } catch (err) {
    return failJob(ctx, job, err);
  }
  return finishJob(ctx, job, response);
}

/** BUG-0324: einen Lauf, den das Backend noch kennt, nach einem Neustart zu Ende lesen. */
export function resumeJob(ctx: ScanRunCtx, entry: ScanBackendEntry, job: PentestScanJob): void {
  void (async () => {
    let response;
    try {
      response = await entry.backend.resume!(job.sourceRef!, AbortSignal.timeout(leine(job, entry, ctx.config.timeoutMs)));
    } catch (err) {
      return failJob(ctx, job, err);
    }
    return finishJob(ctx, job, response);
  })().catch((err: unknown) => {
    ctx.deps.logger?.error(`Wiederangesetzter Lauf ${job.id} fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`);
  });
}

/** Restliche Zeitgrenze des Hubs für diesen Lauf (K9). */
export function leine(job: PentestScanJob, entry: ScanBackendEntry, fallbackTimeoutMs: number): number {
  return (entry.decl.jobTimeoutMs ?? fallbackTimeoutMs) - (Date.now() - Date.parse(job.startedAt ?? job.createdAt));
}

async function failJob(ctx: ScanRunCtx, job: PentestScanJob, err: unknown): Promise<ScanCall<{ job: PentestScanJob }>> {
  job.state = isTimeout(err) ? "timeout" : "failed";
  job.error = err instanceof Error ? err.message : String(err);
  job.finishedAt = ctx.now();
  await ctx.journal.append(job);
  return { ok: false, error: job.error };
}

async function finishJob(ctx: ScanRunCtx, job: PentestScanJob, response: ScanBackendResponse): Promise<ScanCall<{ job: PentestScanJob }>> {
  const summary: PentestJobSummary = {
    hosts: response.parsed.hosts.length,
    hostsUp: response.parsed.hosts.filter((h) => h.status !== null && /up/i.test(h.status)).length,
    portsOpen: response.parsed.hosts.reduce((n, h) => n + h.ports.filter((p) => p.endsWith(":open")).length, 0),
    findings: response.parsed.findings.length,
    truncated: (response.output?.length ?? 0) >= SCAN_OUTPUT_MAX_CHARS,
  };
  const blob = await ctx.journal.blobPut(JSON.stringify(response));
  if (Buffer.byteLength(JSON.stringify({ ...job, summary, blob }), "utf8") > SCAN_EVENT_MAX_BYTES) {
    ctx.deps.logger?.warn("Journal-Zeile trotz Blob über der K5-Grenze — Felder kappen");
  }
  job.state = "done";
  job.finishedAt = ctx.now();
  job.summary = summary;
  job.blob = blob;
  await ctx.journal.append(job);
  return { ok: true, job };
}

/** Läuft im Hintergrund — der Start soll antworten, während das Backend noch arbeitet (BUG-0323). */
export function fireJob(ctx: ScanRunCtx, entry: ScanBackendEntry, job: PentestScanJob, request: PentestScanRequest): void {
  executeJob(ctx, entry, job, request).catch((err) => {
    ctx.deps.logger?.error(`Scan-Lauf ${job.id} im Hintergrund fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`);
  });
}

function isTimeout(err: unknown): boolean {
  return (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError"))
    || (err instanceof ScanBackendError && err.state === "unreachable" && /timeout|abort/i.test(err.message));
}
