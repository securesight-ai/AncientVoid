/** Public API of this module (ADR-0020). Other modules import only from here. */
export {
  buildSingleFactoryPlan,
  toFabricId,
  toReqId,
  type SingleFactoryCriterion,
  type SingleFactoryLimits,
  type SingleFactoryPlan,
  type SingleFactoryPlanInput,
} from "../../../../../apps/hub/src/features/fabric/domain/single-factory.ts";

export {
  FabricAdmission,
  type ActCheckResult,
  type AdmitChildInput,
  type AdmitChildResult,
  type AdmitChildRole,
} from "../../../../../apps/hub/src/features/fabric/domain/admission.ts";

export {
  FabricBudgetLedger,
  poolForRole,
  type BudgetReservation,
  type BudgetReserveResult,
  type BudgetRolePool,
} from "../../../../../apps/hub/src/features/fabric/domain/budget-ledger.ts";

export { intersectOwnership, pathCoveredBy } from "../../../../../apps/hub/src/features/fabric/domain/ownership.ts";

export {
  factoryDependencyGraph,
  hasCycle,
  resolveReadyFactoryIds,
  resolveReadyTaskIds,
  taskDependencyGraph,
} from "../../../../../apps/hub/src/features/fabric/domain/dag.ts";

export {
  createFabricProjectRecord,
  FabricProjectRuntime,
  type FabricFactoryNode,
  type FabricProjectRecord,
  type FabricTaskNode,
  type LeaseAcquireResult,
  type LeaseFenceResult,
  type OutboxEnqueueResult,
} from "../../../../../apps/hub/src/features/fabric/domain/project-runtime.ts";

export { FabricProjectStore } from "./store.ts";

export {
  reconcileFabricProject,
  type ReconcileOptions,
  type ReconcileResult,
} from "../../../../../apps/hub/src/features/fabric/domain/reconciler.ts";

export {
  evidenceSeedsForScope,
  invalidateEvidenceTransitive,
  type FabricEvidenceRef,
  type InvalidateEvidenceResult,
} from "../../../../../apps/hub/src/features/fabric/domain/evidence-index.ts";

export {
  projectPlanPatch,
  validatePlanPatch,
  type PlanPatchRejectCode,
  type PlanPatchValidationContext,
  type PlanPatchValidationErr,
  type PlanPatchValidationOk,
  type PlanPatchValidationResult,
} from "../../../../../apps/hub/src/features/fabric/domain/plan-patch-validator.ts";

export {
  applyValidatedPlanPatch,
  FabricPlannerAdapter,
  previewPlanPatch,
  type ApplyPlanPatchOk,
  type ApplyPlanPatchOptions,
  type ApplyPlanPatchResult,
} from "../../../../../apps/hub/src/features/fabric/domain/planner.ts";

export {
  evaluateReleaseGate,
  type EvaluateReleaseGateInput,
  type ReleaseGateActor,
} from "../../../../../apps/hub/src/features/fabric/domain/release-gate.ts";

export {
  FabricMergeQueue,
  type CasPromoteResult,
  type MergeEnqueueResult,
} from "../../../../../apps/hub/src/features/fabric/domain/merge-queue.ts";

export {
  FabricIntegrationController,
  buildCombinedCandidate,
  buildCompletionReport,
  ownershipConflicts,
  type BuildCandidateResult,
  type ConstituentOffer,
  type FinalizePromotionInput,
  type FinalizePromotionResult,
  type IntegrateAndEnqueueInput,
  type IntegrateAndEnqueueResult,
} from "../../../../../apps/hub/src/features/fabric/application/integration-controller.ts";

export {
  buildShadowWatch,
  defaultAutomatedQualificationProfile,
  evaluateQualification,
  evaluateShadowParity,
  finalizeShadow,
  isShadowWatchComplete,
  migrateLegacyDarkMerge,
  shadowAllowsMerge,
  type FinalizeShadowInput,
} from "../../../../../apps/hub/src/features/fabric/domain/shadow.ts";

export {
  FabricFingerprintRegistry,
  acquireRecoveryLease,
  buildFailureFingerprint,
  computeExactDigest,
  computeGroupingDigest,
  fingerprintSkipsMandatoryGates,
  normalizeFailureText,
  requiredGatesAfterFingerprint,
  requiresReverification,
  type FingerprintSeed,
  type ObserveFingerprintInput,
  type ObserveFingerprintResult,
} from "./fingerprint-registry.ts";

export {
  buildFabricProjectView,
  toFabricProjectSummary,
  type BuildFabricProjectViewInput,
} from "../../../../../apps/hub/src/features/fabric/domain/observability.ts";

export {
  FabricEntireAdapter,
  provenanceValidationToReleaseCode,
  validateProvenanceManifest,
  type EntireCleanupInput,
  type EntireCliRunner,
  type EntireObserveInput,
  type EntirePrepareInput,
  type EntireProbeInput,
  type EntireResolveInput,
  type EntireRestoreContextInput,
  type EntireSyncApprovedInput,
  type FabricEntireAdapterOptions,
  type ProvenanceExpectedContext,
  type ValidateProvenanceInput,
} from "../../../../../apps/hub/src/features/fabric/application/entire-adapter.ts";

export {
  FabricService,
  type FabricControlResult,
} from "../../../../../apps/hub/src/features/fabric/application/service.ts";

export { normalizeFabricProjectRecord } from "../../../../../apps/hub/src/features/fabric/domain/project-runtime.ts";

export {
  SPIKE_ENTIRE_0135_HARNESS_ROWS,
  assertBuilderWorkspaceIsolation,
  assessMergeLineage,
  buildHarnessMatrixReport,
  chooseIsolationMode,
  evaluateBaseOracle,
  measureLocalMergeParents,
  probeGitIsolation,
  recommendMergeStrategy,
  spikeFindings,
  type BuilderIsolationCheckInput,
  type BuilderIsolationCheckResult,
  type ChooseIsolationInput,
  type EvaluateBaseOracleInput,
  type GitIsolationProbeResult,
  type HarnessProbeRow,
  type AssessMergeLineageInput,
} from "./isolation-spike.ts";

export {
  cleanBuilderIsolation,
  evaluateHoldoutBatch,
  produceEvidence,
  resourcesExposeEvaluatorSecrets,
  runNegativFixtures,
  type ProduceEvidenceContext,
} from "../../../../../apps/hub/src/features/fabric/application/evidence-producer.ts";

export {
  buildLearningCurateFeed,
  curateLessonsFromFeed,
  evaluateLearningApply,
  produceLearningLesson,
  toSkillCurateLesson,
  type ProduceLearningLessonInput,
  type SkillCurateLesson,
} from "../../../../../apps/hub/src/features/fabric/application/learning-producer.ts";

export {
  QUALIFIED_HARNESS_CANDIDATES,
  assertHookEgressLocked,
  bindCheckpoint,
  bindSessionCapture,
  buildHubHarnessManifest,
  emitFactoryHarnessBundle,
  qualifyHarnessAdapter,
  type BindCheckpointInput,
  type BindSessionCaptureInput,
  type BuildHubHarnessManifestInput,
  type EmitFactoryHarnessBundleInput,
  type HookEgressCheckInput,
  type QualifyHarnessInput,
} from "../../../../../apps/hub/src/features/fabric/application/harness-hooks.ts";

export {
  fabricEvidenceAttemptDir,
  readFactoryHarnessFiles,
  writeFactoryHarnessFiles,
  type HarnessEmissionPayloads,
  type ReadFactoryHarnessFilesResult,
  type WriteFactoryHarnessFilesInput,
  type WriteFactoryHarnessFilesResult,
} from "./harness-emission-fs.ts";

export {
  formatQualificationE2EReportMarkdown,
  runQualificationE2E,
  type RunQualificationE2EInput,
} from "./qualification-e2e.ts";

export {
  QualificationWorkspace,
  contentDigest,
  isSyntheticGitSha,
  type CreateQualificationFixtureInput,
  type QualificationFixtureMode,
} from "./qualification-fixture.ts";
