/** Public API of this module (ADR-0020). Other modules import only from here. */
export { nextOccurrences } from "./schedule.ts";
export { AutomationStore, CLAIM_HISTORY_KEEP } from "./store.ts";
export { AutomationsScheduler, type PrecheckResult } from "./scheduler.ts";
export { AutomationService, type AutomationLauncher, type AutomationPrechecker } from "./service.ts";
