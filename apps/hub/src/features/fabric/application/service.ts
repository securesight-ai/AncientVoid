import type {
  CaptureStatus,
  FabricProjectSummary,
  FabricProjectView as FabricProjectViewT,
  SyncStatus,
} from "@ancientvoid/contracts";
import type { FabricEvidenceRef } from "../domain/evidence-index.ts";
import { buildFabricProjectView, toFabricProjectSummary } from "../domain/observability.ts";
import { FabricProjectRuntime, type FabricProjectRecord } from "../domain/project-runtime.ts";
import type { FabricControlResult } from "./api.ts";
import type { FabricClock, FabricControlStore, FabricEntire, FabricLog, FabricStore } from "./ports.ts";

/**
 * EPIC-P96 T96.11: Hub-seitige Fabric-Observability + Soft-Stop/Resume.
 * T96.13a: optionaler Entire-Hafen für Capture-/Sync-Status.
 * Persistenz über FabricStore (K7); kein LLM.
 */

export type { FabricControlResult } from "./api.ts";

export interface FabricServiceOptions {
  entire?: FabricEntire | null;
  clock?: FabricClock;
  log?: FabricLog;
  /** T96.16: Evidence-/Capture-Status überleben den Neustart; ohne Store bleiben sie im Speicher. */
  control?: FabricControlStore;
}

export class FabricService {
  private readonly store: FabricStore;
  private readonly evidenceByProject = new Map<string, FabricEvidenceRef[]>();
  private readonly control: FabricControlStore | null;
  private entire: FabricEntire | null = null;
  private captureByProject = new Map<
    string,
    { captureStatus: CaptureStatus; syncStatus: SyncStatus; note?: string | null }
  >();

  constructor(store: FabricStore, opts: FabricServiceOptions = {}) {
    this.store = store;
    this.control = opts.control ?? null;
    if (opts.entire) this.entire = opts.entire;
    // clock/log: Composition darf sie schon reichen (T106.55 Producer); hier noch ungenutzt.
    void opts.clock;
    void opts.log;
  }

  /** T96.13a: Entire-Hafen anbinden (Probe-Status → View). */
  setEntireAdapter(adapter: FabricEntire | null): void {
    this.entire = adapter;
  }

  setCaptureSync(
    projectId: string,
    status: { captureStatus: CaptureStatus; syncStatus: SyncStatus; note?: string | null },
  ): void {
    this.captureByProject.set(projectId, status);
    this.control?.update(projectId, { capture: status }, this.nowIso());
  }

  private nowIso(): string {
    return new Date().toISOString();
  }

  /** Test-/Admission-Hilfe: Record schreiben. */
  put(record: FabricProjectRecord): void {
    this.store.put(record);
  }

  setEvidence(projectId: string, entries: readonly FabricEvidenceRef[]): void {
    this.evidenceByProject.set(projectId, [...entries]);
    this.control?.update(projectId, { evidence: [...entries] }, this.nowIso());
  }

  list(): FabricProjectSummary[] {
    const out: FabricProjectSummary[] = [];
    for (const id of this.store.listProjectIds()) {
      const view = this.view(id);
      if (view) out.push(toFabricProjectSummary(view));
    }
    return out;
  }

  view(projectId: string): FabricProjectViewT | null {
    const record = this.store.load(projectId);
    if (!record) return null;
    const saved = this.control?.load(projectId);
    const capture = this.captureByProject.get(projectId) ?? saved?.capture ?? undefined;
    const entireAdapter = this.entire?.adapterStatus ?? "deferred";
    return buildFabricProjectView({
      record,
      evidence: this.evidenceByProject.get(projectId) ?? saved?.evidence ?? [],
      entireAdapter,
      ...(capture?.captureStatus !== undefined ? { captureStatus: capture.captureStatus } : {}),
      ...(capture?.syncStatus !== undefined ? { syncStatus: capture.syncStatus } : {}),
      ...(capture?.note !== undefined ? { captureNote: capture.note } : {}),
    });
  }

  stop(projectId: string, at: string): FabricControlResult {
    const record = this.store.load(projectId);
    if (!record) return { ok: false, reason: "Projekt unbekannt", code: "not_found" };
    const runtime = new FabricProjectRuntime(record);
    const paused = runtime.pause(at);
    if (!paused.ok) return { ok: false, reason: paused.reason, code: "rejected" };
    this.store.put(runtime.snapshot());
    return { ok: true, view: this.view(projectId)! };
  }

  resume(projectId: string, at: string): FabricControlResult {
    const record = this.store.load(projectId);
    if (!record) return { ok: false, reason: "Projekt unbekannt", code: "not_found" };
    const runtime = new FabricProjectRuntime(record);
    const resumed = runtime.resume(at);
    if (!resumed.ok) return { ok: false, reason: resumed.reason, code: "rejected" };
    this.store.put(runtime.snapshot());
    return { ok: true, view: this.view(projectId)! };
  }

  cancel(projectId: string, at: string): FabricControlResult {
    const record = this.store.load(projectId);
    if (!record) return { ok: false, reason: "Projekt unbekannt", code: "not_found" };
    const runtime = new FabricProjectRuntime(record);
    if (runtime.isTerminal() && record.phase === "cancelled") {
      return { ok: true, view: this.view(projectId)! };
    }
    if (runtime.isTerminal()) {
      return { ok: false, reason: `Projekt ist terminal (${record.phase})`, code: "rejected" };
    }
    runtime.cancel(at);
    this.store.put(runtime.snapshot());
    return { ok: true, view: this.view(projectId)! };
  }

  get root(): string {
    return this.store.root;
  }
}
