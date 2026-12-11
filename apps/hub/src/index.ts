/** @ancientvoid/hub public API (ADR-0020). */
export { createHubApp, redactUrl } from "./composition/app.ts";
export type { HubAppDeps, VaultHttpRegistration } from "./composition/app-deps.ts";
export { WS_PROTOCOL_VERSION } from "@ancientvoid/contracts";
