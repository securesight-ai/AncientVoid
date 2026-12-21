import type { ProjectMetrics } from "../domain/metrics.ts";
import type {
  CaptureStatus,
  FabricProjectIntent,
  FabricProjectSummary,
  FabricProjectView,
  SyncStatus,
} from "@ancientvoid/contracts";

/** Soft-Stop/Resume/Cancel: Ansicht oder Ablehnung mit Code. */
export type FabricControlResult =
  | { ok: true; view: FabricProjectView }
  | { ok: false; reason: string; code: "not_found" | "rejected" };

/** T96.14 S2: Anlegen — Ansicht (neu oder Wiederholung) oder Ablehnung mit stabilem Code. */
export type FabricCreateCode = "fabric_off" | "project_not_allowed" | "base_unresolved" | "plan_invalid" | "key_conflict";
export type FabricCreateResult =
  | { ok: true; view: FabricProjectView; created: boolean }
  | { ok: false; code: FabricCreateCode; reason: string };

/**
 * EPIC-P106 T106.55: was die Fabric-Routen und HubAppDeps von Fabric brauchen —
 * Liste, Ansicht, Soft-Stop/Resume/Cancel. Capture-/Sync setzt der Dienst optional.
 */
export interface FabricApi {
  list(): FabricProjectSummary[];
  view(projectId: string): FabricProjectView | null;
  stop(projectId: string, at: string): FabricControlResult;
  resume(projectId: string, at: string): FabricControlResult;
  cancel(projectId: string, at: string): FabricControlResult;
  metrics?(projectId: string): ProjectMetrics | null;
  create?(input: { intent: FabricProjectIntent; idempotencyKey: string; at: string }): Promise<FabricCreateResult>;
  setCaptureSync?(
    projectId: string,
    status: { captureStatus: CaptureStatus; syncStatus: SyncStatus; note?: string | null },
  ): void;
}
