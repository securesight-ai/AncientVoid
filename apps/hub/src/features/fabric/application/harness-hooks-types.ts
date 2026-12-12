/**
 * EPIC-P96 T96.13b / P112 T112.54: Typen für Factory-/Harness-Hooks.
 */
import {
  FABRIC_CANDIDATE_HARNESSES,
  type CheckpointBinding as CheckpointBindingT,
  type FactoryHarnessEmission as FactoryHarnessEmissionT,
  type FabricProvenanceProfile,
  type FabricSyncPolicy,
  type HookEgressChannel,
  type QualifiedHarnessAdapter as QualifiedHarnessAdapterT,
  type SessionCaptureBinding as SessionCaptureBindingT,
  type CaptureStatus,
  type SyncStatus,
} from "@ancientvoid/contracts";

export const QUALIFIED_HARNESS_CANDIDATES = new Set<string>(FABRIC_CANDIDATE_HARNESSES);

export interface BindSessionCaptureInput {
  bindingId?: string;
  projectId: string;
  factoryId: string;
  taskId: string;
  attemptId: string;
  sessionId: string;
  harness: string;
  workspaceId: string;
  leaseId: string;
  fencingToken: string;
  capturedAt: string;
  /** Bestehende Bindings derselben Projektlaufzeit (Parallele Worker). */
  existing?: readonly SessionCaptureBindingT[];
  /** Aktuell gültiger Lease/Fencing für diesen Attempt. */
  expectedLeaseId: string;
  expectedFencingToken: string;
}

export interface BindCheckpointInput {
  bindingId?: string;
  projectId: string;
  taskId: string;
  attemptId: string;
  sessionId: string;
  checkpointId: string;
  checkpointObjectRef?: string | null;
  candidateSha?: string | null;
  resolved: boolean;
  boundAt: string;
  /** Session muss zu einem Capture-Binding dieses Attempts gehören. */
  sessionBindings: readonly SessionCaptureBindingT[];
  existingCheckpoints?: readonly CheckpointBindingT[];
}

export interface HookEgressCheckInput {
  /** true wenn Hook Netzwerk/Cloud/Upload anstoßen würde. */
  attemptedChannels: readonly HookEgressChannel[];
  /** Quarantäne nach Secret-/PII-Fund. */
  quarantined?: boolean;
}

export interface QualifyHarnessInput {
  harness: string;
  capability: QualifiedHarnessAdapterT["capability"];
  adapterVersion: string;
  entireVersion: string;
  backend?: string | null;
  headlessOk: boolean;
  worktreeOk: boolean;
  captureOk: boolean;
  qualifiedAt: string;
  matrixReportId?: string | null;
}

export interface BuildHubHarnessManifestInput {
  id?: string;
  projectId?: string | null;
  entireVersion: string;
  backend?: string | null;
  updatedAt: string;
  candidates: readonly QualifyHarnessInput[];
  detail?: string;
}

export interface EmitFactoryHarnessBundleInput {
  projectId: string;
  factoryId: string;
  taskId: string;
  attemptId: string;
  profile: FabricProvenanceProfile;
  syncPolicy: FabricSyncPolicy;
  captureStatus: CaptureStatus;
  syncStatus: SyncStatus;
  sessionId?: string | null;
  hasCheckpointBinding: boolean;
  /** Oracle-Observation vorhanden (T96.7 Wiring). */
  hasOracleObservation?: boolean;
  /** Learning-Feed vorhanden (T96.10b Wiring). */
  hasLearningFeed?: boolean;
  emittedAt: string;
  emissions?: readonly FactoryHarnessEmissionT[];
}
