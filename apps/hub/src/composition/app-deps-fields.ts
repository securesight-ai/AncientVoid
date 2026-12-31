/**
 * T112.116: die Dienste von `HubAppDeps`, die der Typ verlangt. Wer einen nicht verdrahtet, übergibt
 * `disabled(name)` aus `composition/disabled/` — das Null-Objekt wirft laut, wenn jemand es benutzt.
 */
export const SERVICE_FIELDS = ["attachments", "settings", "vault", "access", "accessWatch", "mainSync", "automations", "knowledge", "externalJobs", "swarm", "teamPairing", "scan", "darkFactory", "darkTriggers", "fabric", "push", "inference", "inferenzPforte", "chatEngines", "desktop", "media", "player", "reviews", "trust", "browser", "devices", "forge", "approvals", "operations", "webauthn", "store", "claudeLive", "statistics", "search", "hostMetrics", "aimetrics", "netz", "metrics"] as const;
