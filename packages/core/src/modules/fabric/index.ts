/** Public API of this module (ADR-0020). Other modules import only from here.
 * T106.54: infrastructure liegt unter features/fabric/infrastructure/ und wird
 * nicht mehr über diesen Barrel re-exportiert (verdrahtung-nur-in-composition).
 * Qualification-Treiber → apps/hub/test/features/fabric/support/.
 */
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
  assertBuilderWorkspaceIsolation,
  type BuilderIsolationCheckInput,
  type BuilderIsolationCheckResult,
} from "../../../../../apps/hub/src/features/fabric/domain/builder-isolation.ts";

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
