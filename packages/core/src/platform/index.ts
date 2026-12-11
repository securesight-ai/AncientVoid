/** Platform services (ADR-0020): no module imports from here in reverse. */
export { HubConfig, DarkFactoryConfig, AdapterRegistration, LoopRegistration, ReportingSinkRegistration, DEFAULT_CONFIG, loadConfig, resolveAdapterModule, loadReportingSinks, type LoadedConfig, type BuiltinAdapters } from "./config.ts";
