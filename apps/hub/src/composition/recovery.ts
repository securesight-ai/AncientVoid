/**
 * Composition: Wiederherstellung beim Start (K7), aus legacy.ts gelöst (EPIC-P106 T106.67).
 */
import type { SessionsApi } from "../features/sessions/application/api.ts";

type RecoveryLog = { info(message: string, fields?: Record<string, unknown>): void; warn(message: string, fields?: Record<string, unknown>): void };

/**
 * K7: Sessions aus JSONL und Snapshots wiederherstellen, bevor der Hub Verkehr annimmt; fehlende
 * Zug-Messwerte werden danach aus dem JSONL nachgebaut, ohne den Start zu blockieren.
 * BUG-0487: Hängt eine Wiederherstellung, nennt recoverAll im Journal, welche — der Hub lauscht
 * trotzdem (gewartet wird nur `recoveryWaitMs`).
 */
export async function recoverSessions(sessions: SessionsApi, logger: RecoveryLog): Promise<void> {
  const recovery = await sessions.recoverAll();
  const stand = { recovered: recovery.recovered, failed: recovery.failed, reaped: recovery.reaped.length, pending: recovery.pending };
  logger[recovery.pending > 0 ? "warn" : "info"](recovery.pending > 0 ? "recovery pending after start" : "recovery finished", stand);
  void sessions
    .backfillTurnMetrics()
    .then((n) => logger.info("turn metrics backfilled", { sessions: n }))
    .catch((err) => logger.warn("turn metrics backfill failed", { err: err instanceof Error ? err.message : String(err) }));
}
