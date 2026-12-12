import { z } from "zod";
import type { PentestJobDetail, PentestScanJob, PentestStatus } from "@ancientvoid/contracts";
import {
  PentestScanRequest,
  ScanBackendResponse as ScanBackendResponseSchema,
  SCAN_OUTPUT_MAX_CHARS,
  type PentestSettingsBackend,
  type ScanProfile,
  type ScanTargetEntry,
  type ScanToolDecl,
} from "@ancientvoid/contracts";
import { ScanBackendError } from "./backend.ts";
import { scanIo } from "./io-defaults.ts";
import { createScanJournal, type ScanJournal } from "./journal.ts";
import type { ScanIo } from "./ports.ts";
import { buildScanBackends, collectTargets, type ScanBackendEntry } from "./service-backends.ts";
import {
  beginJob,
  executeJob,
  fireJob,
  leine,
  pickBackend,
  refuseOffList,
  resumeJob,
  type ScanRunCtx,
} from "./service-run.ts";
import type { ScanServiceConfig, ScanServiceDeps } from "./service-types.ts";

export type { ScanServiceConfig, ScanServiceDeps, ScanSettings } from "./service-types.ts";

/**
 * EPIC-P80 (ADR-0118): der Scan-Dienst. Auftraggeber und Anzeiger, nie
 * Ausführungswerk — der Adapter bringt die Ergebnisse, der Hub schreibt sie
 * ins Journal (K7) und lagert Volltexte als Blob (K5). Der Analysekopf bleibt
 * der unsrige: geparst wird deterministisch, Backend-Text ist Daten, nie
 * Anweisung (PRD §8.5, D3).
 *
 * EPIC-P93 (ADR-0118 Nachtrag): der Dienst bedient mehrere Backends — das Deck
 * (P80) und ARTEX, jedes für seinen Zweck. Ein Lauf geht an das Backend, das
 * das Profil bedient; die Bestände bleiben getrennt, der Journal-Eintrag nennt
 * das Backend. Ohne Konfiguration fehlt kein Backend still: `backends` bleibt
 * leer und der Status sagt es (K10).
 * EPIC-P112 T112.28: I/O hinter ScanIo; Lauf-Helfer in service-run.ts.
 */

/** Pseudo-Session für Freigaben ohne Session-Kontext (Muster knowledge). */
const SCAN_SESSION = "pentest";

/** Persistierter Freigaben-Payload (ADR-0019): beim Ausführen neu geprüft, nie geglaubt. */
const ScanRunPayload = z.object({ request: PentestScanRequest, actor: z.string().nullable() });

type ScanCall<T> = ({ ok: true } & T) | { ok: false; error: string };

export class ScanService {
  private readonly config: ScanServiceConfig;
  private readonly deps: ScanServiceDeps & { io: ScanIo };
  private readonly journal: ScanJournal;
  private readonly backends: ScanBackendEntry[];
  private statusCache: PentestStatus;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(config: ScanServiceConfig, deps: ScanServiceDeps, dir: string) {
    this.config = config;
    const io = deps.io ?? scanIo();
    this.deps = { ...deps, io };
    this.journal = createScanJournal(io, dir, { windowHours: config.windowHours });
    this.backends = buildScanBackends(config, io);
    this.statusCache = this.summaryStatus();
  }

  private runCtx(): ScanRunCtx {
    return {
      config: this.config,
      deps: this.deps,
      journal: this.journal,
      backends: this.backends,
      statusDetail: this.statusCache.detail,
      llmProfileFor: (decl) => this.llmProfileFor(decl),
      now: () => this.now(),
    };
  }

  /** Der wirksame Profilwert: die Einstellung schlägt den Konfigurations-Default (AC-P93-7). */
  private llmProfileFor(decl: ScanBackendEntry["decl"]): string | null {
    const gespeichert = this.deps.settings?.get(`pentest.backend.${decl.id}.llmProfile`);
    return gespeichert ?? decl.llmProfile ?? null;
  }

  /** GET/PUT /api/settings/pentest/backends/:id (AC-P93-7). */
  settingsView(): PentestSettingsBackend[] {
    return this.backends.map((b) => ({
      id: b.decl.id,
      label: b.decl.label,
      kind: b.decl.kind,
      llmProfile: this.deps.settings?.get(`pentest.backend.${b.decl.id}.llmProfile`) ?? null,
      defaultLlmProfile: b.decl.llmProfile ?? null,
      editable: b.editable,
    }));
  }

  setLlmProfile(backendId: string, value: string | null): { ok: true } | { ok: false; error: string } {
    const entry = this.backends.find((b) => b.decl.id === backendId);
    if (!entry) return { ok: false, error: `Kein Backend „${backendId}" — die Liste oben nennt die.` };
    if (!entry.editable) return { ok: false, error: `${entry.decl.label} nimmt kein Profil pro Auftrag an — das steht in der Konfiguration.` };
    if (!this.deps.settings) return { ok: false, error: "Kein Einstellungsspeicher — hier ist nichts zu setzen." };
    this.deps.settings.set(`pentest.backend.${backendId}.llmProfile`, value);
    return { ok: true };
  }

  /** K7: Journal neu aufbauen; Läufe aus einem früheren Prozess sterben sichtbar —
   * außer das Backend kennt den Lauf noch und kann ihn zu Ende lesen (BUG-0324, ADR-0118). */
  async load(): Promise<void> {
    await this.journal.load();
    const ctx = this.runCtx();
    for (const job of this.journal.jobs()) {
      if (job.state !== "queued" && job.state !== "running") continue;
      const entry = job.sourceRef ? this.backends.find((b) => b.decl.id === job.backend || b.decl.label === job.backend) : undefined;
      if (entry?.backend.resume && leine(job, entry, this.config.timeoutMs) > 0) {
        resumeJob(ctx, entry, job);
        continue;
      }
      await this.journal.append({ ...job, state: "failed", finishedAt: this.now(), error: "Hub neu gestartet — der Lauf endete nicht (K7-Aufarbeitung)", approvalId: job.approvalId });
    }
  }

  start(): void {
    void this.probe();
    this.timer = setInterval(() => void this.probe(), this.config.probeIntervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  status(): PentestStatus {
    return this.statusCache;
  }

  targets(): ScanTargetEntry[] {
    return collectTargets(this.backends, this.config.targets);
  }

  /** Die Ziel- und Profilliste je Backend für PWA und hubctl (EPIC-P93). */
  backendsView(): { id: string; label: string; kind: "deck-http" | "artex"; targets: ScanTargetEntry[]; profiles: ScanProfile[] }[] {
    return this.backends.map((b) => ({ id: b.decl.id, label: b.decl.label, kind: b.decl.kind, targets: b.decl.targets, profiles: b.decl.profiles }));
  }

  tools(): ScanToolDecl[] {
    return this.config.tools;
  }

  async probe(): Promise<PentestStatus> {
    for (const entry of this.backends) {
      try {
        await entry.backend.probe();
        entry.state = "ok";
        entry.detail = null;
      } catch (err) {
        entry.state = err instanceof ScanBackendError ? err.state : "unreachable";
        entry.detail = err instanceof Error ? err.message : String(err);
      }
      entry.checkedAt = this.now();
    }
    this.statusCache = this.summaryStatus();
    return this.statusCache;
  }

  /** Die Kopfzeile: der Zustand des BACKENDS, das tatsächlich bedient (P93). */
  private summaryStatus(): PentestStatus {
    if (this.backends.length === 0) {
      return {
        configured: false,
        state: "config",
        detail: this.config.enabled
          ? "Kein Backend angebunden — pentest.backends bzw. pentest.backendUrl fehlt (credentialsFile als Dateireferenz, ADR-0011)."
          : "pentest.enabled ist aus.",
        checkedAt: null,
        probeIntervalMs: this.config.probeIntervalMs,
        backends: [],
      };
    }
    const defaultBackend = this.backends[0]!;
    return {
      configured: true,
      state: defaultBackend.state,
      detail: defaultBackend.detail,
      checkedAt: defaultBackend.checkedAt,
      probeIntervalMs: this.config.probeIntervalMs,
      backends: this.backends.map((b) => ({
        id: b.decl.id,
        label: b.decl.label,
        kind: b.decl.kind,
        configured: true,
        state: b.state,
        detail: b.detail,
        checkedAt: b.checkedAt,
        profiles: b.decl.profiles,
        llmProfile: this.llmProfileFor(b.decl),
        editable: b.editable,
      })),
    };
  }

  jobs(): PentestScanJob[] {
    return this.journal.jobs();
  }

  async detail(id: string): Promise<PentestJobDetail | null> {
    const job = this.journal.get(id);
    if (!job) return null;
    if (!job.blob) return { job, parsed: null, output: null, truncated: false };
    const raw = await this.journal.blobGet(job.blob.hash);
    if (!raw) return { job, parsed: null, output: null, truncated: job.summary?.truncated ?? false };
    let stored: unknown;
    try {
      stored = JSON.parse(raw);
    } catch {
      return { job, parsed: null, output: null, truncated: true };
    }
    const parsed = ScanBackendResponseSchema.safeParse(stored);
    if (!parsed.success) return { job, parsed: null, output: null, truncated: true };
    return {
      job,
      parsed: parsed.data,
      output: typeof parsed.data.output === "string" ? parsed.data.output.slice(0, SCAN_OUTPUT_MAX_CHARS) : null,
      truncated: job.summary?.truncated ?? false,
    };
  }

  /** Direkter Lauf (Policy `allow`). Riskante Tools bleiben am Approval-Weg (D4). */
  async scanNow(raw: unknown, _actor: string | null): Promise<ScanCall<{ job: PentestScanJob }>> {
    const request = PentestScanRequest.safeParse(raw);
    if (!request.success) return { ok: false, error: `${request.error.issues[0]?.path.join(".") || "target"}: ${request.error.issues[0]?.message ?? "ungültig"}` };
    const begun = await beginJob(this.runCtx(), request.data, null);
    if (!begun.ok) return begun;
    return executeJob(this.runCtx(), begun.entry, begun.job, request.data);
  }

  /** BUG-0323: Start und Antwort — der Lauf läuft im Hintergrund, das Ergebnis kommt über detail(). */
  async startScan(raw: unknown, _actor: string | null): Promise<ScanCall<{ job: PentestScanJob }>> {
    const request = PentestScanRequest.safeParse(raw);
    if (!request.success) return { ok: false, error: `${request.error.issues[0]?.path.join(".") || "target"}: ${request.error.issues[0]?.message ?? "ungültig"}` };
    const begun = await beginJob(this.runCtx(), request.data, null);
    if (!begun.ok) return begun;
    fireJob(this.runCtx(), begun.entry, begun.job, request.data);
    return { ok: true, job: begun.job };
  }

  /** Freigabe-Weg (Policy `approve`): einwerfen, entscheiden lassen, ausführen. */
  requestScan(raw: unknown, actor: string | null): { approvalId: string; summary: string } | { error: string } | null {
    const request = PentestScanRequest.safeParse(raw);
    if (!request.success) return { error: `${request.error.issues[0]?.path.join(".") || "target"}: ${request.error.issues[0]?.message ?? "ungültig"}` };
    if (!this.backends.length) return { error: this.statusCache.detail ?? "Kein Backend angebunden." };
    const entry = pickBackend(this.backends, request.data);
    if (!entry) return { error: `Kein Backend bedient Profil ${request.data.profile} auf „${request.data.target}" — die Liste oben nennt die.` };
    const refused = refuseOffList(request.data.target, entry, this.config.targets);
    if (refused) return { error: refused };
    if (!this.deps.approvals || !this.deps.operations) return { error: "Keine Freigabe-Warteschlange konfiguriert — hier ist nichts zu fragen." };
    const summary = `${actor ?? "Jemand"} möchte einen ${request.data.profile}-Scan auf „${request.data.target}" (${request.data.tool}).`;
    const req = this.deps.approvals.create(SCAN_SESSION, "write", "scan.run", summary);
    this.deps.operations.create(req.id, SCAN_SESSION, "scan.run", { request: request.data, actor }, 0, actor);
    return { approvalId: req.id, summary };
  }

  /** Führt eine freigegebene Anfrage genau einmal aus (ADR-0019), aufgerufen aus der Decide-Route. */
  async applyApprovedScan(approvalId: string): Promise<{ ok: boolean; detail?: string }> {
    const ops = this.deps.operations;
    if (!ops) return { ok: false, detail: "no operation store" };
    const op = ops.get(approvalId);
    if (!op || op.kind !== "scan.run") return { ok: false, detail: "no pending scan for this approval" };
    const payload = ScanRunPayload.safeParse(op.payload);
    if (!payload.success) return { ok: false, detail: "Payload der Freigabe hat die erwartete Form nicht mehr." };
    if (!ops.transition(op.id, ["pending"], "dispatching")) return { ok: false, detail: `operation already ${ops.get(op.id)?.state ?? "gone"}` };
    const begun = await beginJob(this.runCtx(), payload.data.request, approvalId);
    if (!begun.ok) {
      ops.transition(op.id, ["dispatching"], "failed", begun.error);
      return { ok: false, detail: begun.error };
    }
    fireJob(this.runCtx(), begun.entry, begun.job, payload.data.request);
    ops.transition(op.id, ["dispatching"], "done", `job ${begun.job.id}`);
    return { ok: true, detail: begun.job.id };
  }

  private now(): string {
    return new Date().toISOString();
  }
}
