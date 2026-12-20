import type {
  CaptureStatus,
  FabricProjectIntent,
  FabricProjectSummary,
  FabricProjectView as FabricProjectViewT,
  SyncStatus,
} from "@ancientvoid/contracts";
import type { FabricEvidenceRef } from "../domain/evidence-index.ts";
import { buildFabricProjectView, toFabricProjectSummary } from "../domain/observability.ts";
import { FabricProjectRuntime, type FabricProjectRecord } from "../domain/project-runtime.ts";
import { buildPlanFromIntent, canonicalJson } from "../domain/intent-plan.ts";
import { createFabricProjectRecord } from "../domain/project-record.ts";
import type { FabricControlResult, FabricCreateResult } from "./api.ts";
import type { FabricClock, FabricControlStore, FabricCreateGate, FabricEntire, FabricHash, FabricLog, FabricStore } from "./ports.ts";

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
  /** T96.14 S2: Digest für Projekt-ID und Auftrag; ohne ihn gibt es kein Anlegen. */
  hash?: FabricHash;
  createGate?: FabricCreateGate;
}

export class FabricService {
  private readonly store: FabricStore;
  private readonly evidenceByProject = new Map<string, FabricEvidenceRef[]>();
  private readonly control: FabricControlStore | null;
  private readonly hash: FabricHash | null;
  private createGate: FabricCreateGate | null;
  private readonly log: FabricLog | null;
  /** Gleichzeitige Anlegen mit gleichem Key teilen sich einen Lauf (kein Doppelschreiben). */
  private readonly creating = new Map<string, { digest: string; run: Promise<FabricCreateResult> }>();
  private entire: FabricEntire | null = null;
  private captureByProject = new Map<
    string,
    { captureStatus: CaptureStatus; syncStatus: SyncStatus; note?: string | null }
  >();

  constructor(store: FabricStore, opts: FabricServiceOptions = {}) {
    this.store = store;
    this.control = opts.control ?? null;
    this.hash = opts.hash ?? null;
    this.createGate = opts.createGate ?? null;
    this.log = opts.log ?? null;
    if (opts.entire) this.entire = opts.entire;
    // clock/log: Composition darf sie schon reichen (T106.55 Producer); hier noch ungenutzt.
    void opts.clock;
  }

  /** T96.14 S2: Gate nachträglich binden (Dark Factory entsteht nach dem Fabric-Dienst). */
  setCreateGate(gate: FabricCreateGate | null): void {
    this.createGate = gate;
  }

  /**
   * T96.14 S2: Fabric-Projekt über die API anlegen. Reihenfolge (K7, append-before-effect):
   * Gates → Basis aus dem Repo → Plan → Steuer-Journal (Auftrags-Digest) → Projekt-Record.
   * Idempotent über den Key: gleicher Auftrag ⇒ dieselbe Ansicht (`created: false`), anderer ⇒ `key_conflict`.
   * Ein Absturz zwischen Journal und Record heilt der nächste Aufruf mit demselben Key.
   */
  create(input: { intent: FabricProjectIntent; idempotencyKey: string; at: string }): Promise<FabricCreateResult> {
    const gate = this.createGate;
    if (!gate || !this.hash) return Promise.resolve({ ok: false, code: "fabric_off", reason: "Fabric-Anlegen ist auf diesem Hub nicht verdrahtet" });
    const projectId = `project-${this.hash.digest({ key: input.idempotencyKey }).slice("sha256:".length, "sha256:".length + 20)}`;
    const digest = this.hash.digest(canonicalJson(input.intent));
    const running = this.creating.get(projectId);
    if (running) {
      return running.digest === digest
        ? running.run.then((r) => (r.ok ? { ...r, created: false } : r))
        : Promise.resolve({ ok: false, code: "key_conflict", reason: "Idempotency-Key gehört zu einem anderen Auftrag" });
    }
    const run = this.createOnce(gate, projectId, digest, input).finally(() => this.creating.delete(projectId));
    this.creating.set(projectId, { digest, run });
    return run;
  }

  private async createOnce(
    gate: FabricCreateGate,
    projectId: string,
    digest: string,
    input: { intent: FabricProjectIntent; idempotencyKey: string; at: string },
  ): Promise<FabricCreateResult> {
    const refuse = (code: Extract<FabricCreateResult, { ok: false }>["code"], reason: string): FabricCreateResult => {
      this.log?.warn("fabric.create abgelehnt", { code, reason, projectId });
      return { ok: false, code, reason };
    };
    if (!gate.enabled()) return refuse("fabric_off", "Not-Aus: darkFactory ist aus");
    const existing = this.store.load(projectId);
    const saved = this.control?.load(projectId).intentDigest ?? null;
    if (saved !== null && saved !== digest) return refuse("key_conflict", "Idempotency-Key gehört zu einem anderen Auftrag");
    if (existing) {
      if (saved === null && this.control) return refuse("key_conflict", "Projekt existiert ohne Auftrags-Digest");
      return { ok: true, view: this.view(projectId)!, created: false };
    }
    const target = await gate.resolveTarget(input.intent.target.project, input.intent.target.targetRef);
    if (!target.ok) return refuse(target.code, target.reason);
    let record;
    try {
      const plan = buildPlanFromIntent(input.intent, { projectId, repo: target.repo, baseSha: target.baseSha, policyRef: gate.policyRef() });
      record = createFabricProjectRecord({ project: plan.project, factories: plan.factories, tasks: plan.tasks, planRevision: plan.planRevision, at: input.at });
    } catch (err) {
      return refuse("plan_invalid", err instanceof Error ? err.message.slice(0, 300) : "Plan ungültig");
    }
    this.control?.update(projectId, { intentDigest: digest }, input.at);
    this.store.put(record);
    this.log?.info("fabric.create", { projectId, factories: record.factories.length, tasks: record.tasks.length });
    return { ok: true, view: this.view(projectId)!, created: true };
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
