/** Public API of this module (ADR-0020). Other modules import only from here. */
export { DarkFactory, type DarkFactoryDeps, type DarkPreflight, type DarkPublication, type DarkStatus } from "./factory.ts";
export { darkTrails } from "./trails.ts";
export { DarkTriggers, type DarkEvent, type DarkSubscription, type DarkTriggerDeps } from "./triggers.ts";
export { readDarkSettings, type DarkSettings } from "./settings.ts";
export type { DarkRefusal, DarkRefusalCode, DarkRunRecord } from "./ledger.ts";
