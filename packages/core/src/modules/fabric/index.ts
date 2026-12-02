/** Public API of this module (ADR-0020). Other modules import only from here. */
export {
  buildSingleFactoryPlan,
  toFabricId,
  toReqId,
  type SingleFactoryCriterion,
  type SingleFactoryLimits,
  type SingleFactoryPlan,
  type SingleFactoryPlanInput,
} from "./single-factory.ts";

export {
  FabricAdmission,
  type ActCheckResult,
  type AdmitChildInput,
  type AdmitChildResult,
  type AdmitChildRole,
} from "./admission.ts";

export {
  FabricBudgetLedger,
  poolForRole,
  type BudgetReservation,
  type BudgetReserveResult,
  type BudgetRolePool,
} from "./budget-ledger.ts";

export { intersectOwnership, pathCoveredBy } from "./ownership.ts";
