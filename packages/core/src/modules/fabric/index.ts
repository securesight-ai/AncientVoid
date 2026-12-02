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
