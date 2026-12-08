/** Platform services (ADR-0020): no module imports from here in reverse. */
export { EventStore, redactEvent } from "./eventstore.ts";
export { createJsonLogger, createConsoleLogger, redactFields } from "./logger.ts";
export { InMemoryMetrics } from "./metrics.ts";
export { HubDatabase, MIGRATIONS, type Migration } from "./db.ts";
export { acquireHubPidLock, acquireBackupLock } from "./datadir-lock.ts";
export { AdapterRegistry, type RegisteredAdapter } from "./adapter-registry.ts";
export { HubConfig, DarkFactoryConfig, AdapterRegistration, LoopRegistration, ReportingSinkRegistration, DEFAULT_CONFIG, loadConfig, resolveAdapterModule, loadReportingSinks, type LoadedConfig, type BuiltinAdapters } from "./config.ts";
export type { ResumableAdapter } from "./idle-resume.ts";
export { pathWithin, pathStyle, nearestExistingAncestor, type PathStyle } from "./paths.ts";
export {
  parseRemoteUrl,
  parseMrUrl,
  remoteUrl,
  currentBranch,
  headSha,
  commitsAhead,
  remoteBranchSha,
  pushBranch,
  type RemoteIdentity,
  type MrUrlIdentity,
} from "./git.ts";
export { extractText, officeText, geminiExtract } from "./extract.ts";
export { SettingsStore, DEFAULT_GEMINI_MODEL } from "./settings-store.ts";
