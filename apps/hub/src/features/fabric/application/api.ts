import type {
  CaptureStatus,
  FabricProjectSummary,
  FabricProjectView,
  SyncStatus,
} from "@ancientvoid/contracts";

/** Soft-Stop/Resume/Cancel: Ansicht oder Ablehnung mit Code. */
export type FabricControlResult =
  | { ok: true; view: FabricProjectView }
  | { ok: false; reason: string; code: "not_found" | "rejected" };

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
  setCaptureSync?(
    projectId: string,
    status: { captureStatus: CaptureStatus; syncStatus: SyncStatus; note?: string | null },
  ): void;
}
