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
import { FabricAdmission } from "../domain/admission.ts";
import { projectMetricsFrom, type ProjectMetrics } from "../domain/metrics.ts";
import { parseFabricTarget, renderFabricContract } from "../domain/contract-text.ts";
import { buildPlanFromIntent, buildRootGrant, canonicalJson } from "../domain/intent-plan.ts";
import { FabricMergeQueue } from "../domain/merge-queue.ts";
import { reconcileFabricProject } from "../domain/reconciler.ts";
import { bindControl, restoreAdmission, restoreMergeQueue } from "./control-binding.ts";
import { createFabricProjectRecord } from "../domain/project-record.ts";
import type { FabricControlResult, FabricCreateResult } from "./api.ts";
import { dispatchProject, settleProject, cancelDispatches, type DispatchSummary, type FabricDispatcher, type FabricRunProbe } from "./dispatch.ts";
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
  private dispatcher: FabricDispatcher | null = null;
  private probe: FabricRunProbe | null = null;
  private readonly runtimes = new Map<string, { admission: FabricAdmission; queue: FabricMergeQueue }>();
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
    // Ein Journal-Schreiben für Digest und Root-Grant (append-before-effect), dann der Record.
    const admission = new FabricAdmission(buildRootGrant(record.project, input.at));
    this.control?.update(projectId, { intentDigest: digest, admission: admission.snapshot() }, input.at);
    this.runtimes.set(projectId, this.bind(projectId, admission, new FabricMergeQueue()));
    this.store.put(record);
    this.log?.info("fabric.create", { projectId, factories: record.factories.length, tasks: record.tasks.length });
    return { ok: true, view: this.view(projectId)!, created: true };
  }

  private bind(projectId: string, admission: FabricAdmission, queue: FabricMergeQueue): { admission: FabricAdmission; queue: FabricMergeQueue } {
    if (this.control) bindControl({ control: this.control, projectId, now: () => this.nowIso() }, { admission, queue });
    return { admission, queue };
  }

  /**
   * T96.14 S3: Broker und Merge-Queue eines Projekts — nach einem Neustart aus dem Steuer-Journal wiederhergestellt
   * (Grants und Budget bleiben gebucht). `null`: das Projekt kennt keinen Root-Grant (Altbestand aus Tests).
   */
  runtimeOf(projectId: string): { admission: FabricAdmission; queue: FabricMergeQueue } | null {
    const cached = this.runtimes.get(projectId);
    if (cached) return cached;
    if (!this.control) return null;
    const admission = restoreAdmission(this.control, projectId);
    if (!admission) return null;
    const queue = new FabricMergeQueue();
    restoreMergeQueue(this.control, projectId, queue);
    const bound = this.bind(projectId, admission, queue);
    this.runtimes.set(projectId, bound);
    return bound;
  }

  /**
   * T96.14 S5b: der Startvertrag eines Fabric-Tasks für den Dark-Connector — nur für einen Task, der gerade
   * eine aktive Lease trägt (dispatcht), in einem Projekt, das weder pausiert noch beendet ist. Sonst `null`.
   */
  contractFor(target: string): string | null {
    const parsed = parseFabricTarget(target);
    if (!parsed) return null;
    const record = this.store.load(parsed.projectId);
    if (!record || record.cancelledAt || record.pausedAt !== null || new FabricProjectRuntime(record).isTerminal()) return null;
    const node = record.tasks.find((t) => t.spec.id === parsed.taskId);
    if (!node || (node.status !== "leased" && node.status !== "running")) return null;
    const factory = record.factories.find((f) => f.contract.id === node.spec.factoryId)?.contract;
    const digest = this.control?.load(parsed.projectId).intentDigest ?? null;
    if (!factory || !digest) return null;
    return renderFabricContract({ project: record.project, factory, task: node.spec, target, digest });
  }

  /** T96.14 S5: Ausführung binden (Composition: Dark-Lauf). Ohne Dispatcher bleibt es bei bereiten Tasks. */
  setDispatcher(dispatcher: FabricDispatcher | null): void {
    this.dispatcher = dispatcher;
  }

  private dispatchDeps() {
    return {
      store: this.store,
      control: this.control!,
      dispatcher: this.dispatcher!,
      probe: this.probe,
      admissionOf: (p: string) => this.runtimeOf(p)?.admission ?? null,
      enabled: () => this.createGate?.enabled() ?? false,
      log: this.log,
    };
  }

  /** T96.14 S6: Stand der Dark-Läufe (Ergebnis und Kosten) binden. */
  setRunProbe(probe: FabricRunProbe | null): void {
    this.probe = probe;
  }

  /** Ein Zyklus des Tickers: Ergebnisse holen, reconcile aller Projekte (sync), dann Dispatch (async). */
  async runCycle(at: string): Promise<{ projects: number; promoted: number; errors: number; started: number; settled: number }> {
    let settled = 0;
    if (this.control && this.probe && this.createGate?.enabled()) {
      for (const id of this.store.listProjectIds()) {
        try {
          settled += settleProject(this.dispatchDeps(), id, at).settled;
        } catch (err) {
          this.log?.error("fabric.settle fehlgeschlagen", { projectId: id, error: err instanceof Error ? err.message : String(err) });
        }
      }
    }
    const reconciled = this.tickAll(at);
    const total: DispatchSummary = { started: 0, waiting: 0, refused: 0 };
    const dispatcher = this.dispatcher;
    if (dispatcher && this.control) {
      for (const id of this.store.listProjectIds()) {
        try {
          const one = await dispatchProject(this.dispatchDeps(), id, at);
          total.started += one.started;
        } catch (err) {
          this.log?.error("fabric.dispatch fehlgeschlagen", { projectId: id, error: err instanceof Error ? err.message : String(err) });
        }
      }
    }
    return { ...reconciled, started: total.started, settled };
  }

  /** T96.14 S4: Takt aus der Config; 0 oder Unsinn fällt auf 60 s zurück. */
  tickSeconds(): number {
    const seconds = this.createGate?.tickSeconds() ?? 60;
    return Number.isFinite(seconds) && seconds >= 1 ? seconds : 60;
  }

  /**
   * T96.14 S4: ein deterministischer Tick für ein Projekt (kein LLM). Bei Not-Aus passiert nichts.
   * Ein Fehler eines Projekts wird gemeldet, nie geworfen — andere Projekte laufen weiter.
   */
  tick(projectId: string, at: string): { ok: true; promoted: number; persisted: boolean } | { ok: false; reason: string } {
    if (!(this.createGate?.enabled() ?? false)) return { ok: false, reason: "fabric_off" };
    try {
      const record = this.store.load(projectId);
      if (!record) return { ok: false, reason: "not_found" };
      const result = reconcileFabricProject(new FabricProjectRuntime(record), at, { store: this.store });
      return { ok: true, promoted: result.promotedReady.length + result.promotedFactories.length, persisted: result.persisted };
    } catch (err) {
      this.log?.error("fabric.tick fehlgeschlagen", { projectId, error: err instanceof Error ? err.message : String(err) });
      return { ok: false, reason: "error" };
    }
  }

  tickAll(at: string): { projects: number; promoted: number; errors: number } {
    let promoted = 0;
    let errors = 0;
    const ids = this.store.listProjectIds();
    for (const id of ids) {
      const result = this.tick(id, at);
      if (result.ok) promoted += result.promoted;
      else if (result.reason === "error") errors += 1;
      else if (result.reason === "fabric_off") break;
    }
    return { projects: ids.length, promoted, errors };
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
    // T96.17: echte Quellen — Rest-Budget aus dem Ledger, menschliche Eingriffe und Laufzeit aus der Messspur.
    const ledger = this.runtimeOf(projectId)?.admission.ledger;
    const totals = this.control ? projectMetricsFrom(this.control.metrics(projectId)).totals : null;
    return buildFabricProjectView({
      record,
      ...(ledger ? { budgetLedger: ledger } : {}),
      ...(totals ? { humanInterventions: totals.humanInterventions, estimatedCostMinutes: totals.runMs === null ? null : Math.ceil(totals.runMs / 60_000) } : {}),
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
    this.humanAction(projectId, "stop", at);
    return { ok: true, view: this.view(projectId)! };
  }

  resume(projectId: string, at: string): FabricControlResult {
    const record = this.store.load(projectId);
    if (!record) return { ok: false, reason: "Projekt unbekannt", code: "not_found" };
    const runtime = new FabricProjectRuntime(record);
    const resumed = runtime.resume(at);
    if (!resumed.ok) return { ok: false, reason: resumed.reason, code: "rejected" };
    this.store.put(runtime.snapshot());
    this.humanAction(projectId, "resume", at);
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
    this.humanAction(projectId, "cancel", at);
    if (this.control) {
      try {
        cancelDispatches({ control: this.control, admissionOf: (p) => this.runtimeOf(p)?.admission ?? null, dispatcher: this.dispatcher }, projectId, at);
      } catch (err) {
        this.log?.warn("fabric.cancel Kaskade", { projectId, error: err instanceof Error ? err.message : String(err) });
      }
    }
    return { ok: true, view: this.view(projectId)! };
  }

  /** T96.14 S6m: Kennzahlen aus der Messspur; `null`: Projekt unbekannt. */
  metrics(projectId: string): ProjectMetrics | null {
    if (!this.control || !this.store.load(projectId)) return null;
    return projectMetricsFrom(this.control.metrics(projectId));
  }

  /** T96.17: jede Steuerung durch einen Menschen (Stop/Resume/Cancel) ist ein Eingriff in der Messspur. */
  private humanAction(projectId: string, kind: string, at: string): void {
    try {
      this.control?.appendMetric(projectId, { type: "human.intervention", at, taskId: null, kind });
    } catch {
      /* Messen darf nie steuern */
    }
  }

  get root(): string {
    return this.store.root;
  }
}
