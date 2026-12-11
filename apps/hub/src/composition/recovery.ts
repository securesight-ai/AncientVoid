/**
 * Composition: Wiederherstellung beim Start (K7), aus legacy.ts gelöst (EPIC-P106 T106.67).
 */
import type { SessionsService } from "../features/sessions/application/sessions-service.ts";

type RecoveryLog = { info(message: string, fields?: Record<string, unknown>): void; warn(message: string, fields?: Record<string, unknown>): void };

/**
 * K7: Sessions aus JSONL und Snapshots wiederherstellen, bevor der Hub Verkehr annimmt; fehlende
 * Zug-Messwerte werden danach aus dem JSONL nachgebaut, ohne den Start zu blockieren.
 */
export async function recoverSessions(sessions: SessionsService, logger: RecoveryLog): Promise<void> {
  const recovery = await sessions.recoverAll();
  logger.info("recovery finished", { recovered: recovery.recovered, failed: recovery.failed, reaped: recovery.reaped.length });
  void sessions
    .backfillTurnMetrics()
    .then((n) => logger.info("turn metrics backfilled", { sessions: n }))
    .catch((err) => logger.warn("turn metrics backfill failed", { err: err instanceof Error ? err.message : String(err) }));
}
