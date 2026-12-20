/** EPIC-P96 / ADR-0143: Dark-Fabric-Verträge (Schema-Owner `@ancientvoid/contracts`). */

export {
  AcId,
  ContentDigest,
  FABRIC_SCHEMA_VERSION,
  FabricBlueprint,
  FabricBudget,
  FabricId,
  FabricOwnership,
  FabricPromotion,
  FabricProvenanceProfile,
  FabricQualification,
  FabricRiskProfile,
  FabricSyncPolicy,
  GitSha,
  NfrId,
  OwnershipPath,
  ReqId,
  RequirementId,
} from "./common.ts";

export { ProjectSpec, ProjectTarget } from "./project.ts";
export { FabricMeasurementLabel, FabricProjectIntent, IntentFactory, IntentTask } from "./intent.ts";
export { Evidence, EvidenceResult } from "./evidence.ts";
export {
  FactoryContract,
  FactoryResult,
  FactoryResultStatus,
  TaskSpec,
} from "./factory.ts";
export { PlanPatch, PlanPatchType } from "./plan.ts";
export {
  CaptureStatus,
  ProvenanceEntire,
  ProvenanceHarness,
  ProvenanceManifest,
  SyncStatus,
} from "./provenance.ts";
export {
  EntireAdapterStatus,
  EntireCapability,
  EntireCleanupResult,
  EntireObserveResult,
  EntirePrepareResult,
  EntireProbeResult,
  EntireResolveResult,
  EntireRestoreContextResult,
  EntireSyncApprovedResult,
  ProvenanceValidation,
  ProvenanceValidationCode,
} from "./entire-adapter.ts";
export {
  BUILDER_DEFAULT_CAPABILITIES,
  BUILDER_FORBIDDEN_CAPABILITIES,
  BUILDER_FORBIDDEN_RESOURCES,
  BUILDER_FORBIDDEN_WRITE_GLOBS,
  ChildGrant,
  FabricCapability,
  FabricGrantRole,
  FabricGrantTarget,
  RootProjectGrant,
  type FabricGrant,
} from "./grant.ts";
export {
  FabricFactoryStatus,
  FabricLease,
  FabricOutboxEntry,
  FabricOutboxKind,
  FabricProjectPhase,
  FabricTaskStatus,
} from "./state.ts";
export {
  CompletionReport,
  CompletionReportStatus,
  IntegrationCandidate,
  IntegrationConstituent,
  MergeQueueEntry,
  MergeQueueEntryStatus,
  ReleaseGateCode,
  ReleaseGateVerdict,
} from "./integration.ts";
export {
  LegacyDarkMergeMigration,
  LoopShadowNote,
  LoopVerdictNote,
  QualificationFixtureResult,
  QualificationProfile,
  QualificationVerdict,
  ShadowDecision,
  ShadowFinalizeResult,
  ShadowParityPair,
  ShadowParityReport,
  ShadowWatch,
} from "./shadow.ts";
export {
  FailureCategory,
  FailureFingerprint,
  FingerprintRegistryEntry,
  FingerprintRegistryStatus,
  RecoveryAction,
  RecoveryDecision,
  RecoveryLease,
  VerificationGate,
} from "./fingerprint.ts";
export {
  FabricBlocker,
  FabricBlockerCode,
  FabricBudgetView,
  FabricCaptureSyncView,
  FabricCompletionView,
  FabricDagNode,
  FabricDagNodeKind,
  FabricEvidenceCounts,
  FabricEvidenceEntryView,
  FabricProjectSummary,
  FabricProjectView,
  FabricTopologyMode,
} from "./observability.ts";
export {
  BaseOracleCode,
  BaseOracleFailureClass,
  BaseOracleKind,
  BaseOracleVerdict,
  FabricIsolationDecision,
  FabricIsolationMode,
  FabricIsolationReason,
  FabricMergeStrategy,
  FabricSpikeFinding,
  FabricSpikeTopic,
  HarnessMatrixCell,
  HarnessMatrixReport,
  MergeLineageAssessment,
} from "./isolation.ts";
export {
  ComparisonOracleSpec,
  EvidenceProducerRejectCode,
  EvidenceProducerVerdict,
  FabricTrustDomain,
  HoldoutBatchVerdict,
  HoldoutScenario,
  NegativFixture,
  NegativFixtureBatchVerdict,
  NegativFixtureKind,
  OracleKind,
  OracleRunObservation,
} from "./oracle.ts";
export {
  LearningApplyCode,
  LearningApplyVerdict,
  LearningAuthorization,
  LearningClassification,
  LearningCurateFeed,
  LearningLesson,
  LearningMemoryScope,
} from "./learning.ts";
export {
  CheckpointBinding,
  FABRIC_CANDIDATE_HARNESSES,
  FabricCandidateHarness,
  FactoryHarnessBundle,
  FactoryHarnessEmission,
  FactoryHarnessEmissionKind,
  HookEgressChannel,
  HookEgressVerdict,
  HookEgressVerdictCode,
  HubHarnessManifest,
  QualifiedHarnessAdapter,
  SessionCaptureBinding,
  SessionCaptureRejectCode,
  SessionCaptureVerdict,
} from "./harness-hooks.ts";
export {
  QualificationCostMetrics,
  QualificationE2EReport,
  QualificationScenarioKind,
  QualificationScenarioResult,
  QualificationTopology,
} from "./qualification-e2e.ts";
