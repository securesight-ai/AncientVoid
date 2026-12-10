import type {
  CaptureStatus,
  FabricProjectSummary,
  FabricProjectView as FabricProjectViewT,
  SyncStatus,
} from "@ancientvoid/contracts";
import type { FabricEvidenceRef } from "../domain/evidence-index.ts";
import type { FabricEntireAdapter } from "./entire-adapter.ts";
import { buildFabricProjectView, toFabricProjectSummary } from "../domain/observability.ts";
import { FabricProjectRuntime, type FabricProjectRecord } from "../domain/project-runtime.ts";
import { FabricProjectStore } from "../../../../../../packages/core/src/modules/fabric/store.ts";

/**
 * EPIC-P96 T96.11: Hub-seitige Fabric-Observability + Soft-Stop/Resume.
 * T96.13a: optionaler EntireAdapter für Capture-/Sync-Status.
 * Persistenz bleibt FabricProjectStore (K7); kein LLM.
 */

export type FabricControlResult =
  | { ok: true; view: FabricProjectViewT }
  | { ok: false; reason: string; code: "not_found" | "rejected" };

export class FabricService {
  private readonly store: FabricProjectStore;
  private readonly evidenceByProject = new Map<string, FabricEvidenceRef[]>();
  private entireAdapter: FabricEntireAdapter | null = null;
  private captureByProject = new Map<
    string,
    { captureStatus: CaptureStatus; syncStatus: SyncStatus; note?: string | null }
  >();

  constructor(root: string) {
    this.store = new FabricProjectStore(root);
  }

  /** T96.13a: EntireAdapter anbinden (Probe-Status → View). */
  setEntireAdapter(adapter: FabricEntireAdapter | null): void {
    this.entireAdapter = adapter;
  }

  setCaptureSync(
    projectId: string,
    status: { captureStatus: CaptureStatus; syncStatus: SyncStatus; note?: string | null },
  ): void {
    this.captureByProject.set(projectId, status);
  }

  /** Test-/Admission-Hilfe: Record schreiben. */
  put(record: FabricProjectRecord): void {
    this.store.put(record);
  }

  setEvidence(projectId: string, entries: readonly FabricEvidenceRef[]): void {
    this.evidenceByProject.set(projectId, [...entries]);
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
    const capture = this.captureByProject.get(projectId);
    const entireAdapter = this.entireAdapter?.adapterStatus ?? "deferred";
    return buildFabricProjectView({
      record,
      evidence: this.evidenceByProject.get(projectId) ?? [],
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
