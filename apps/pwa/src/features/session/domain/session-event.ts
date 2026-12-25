/**
 * Domänen-Sicht auf ein Session-Ereignis.
 * Bewusst `type: string` — kompatibel mit dem PWA-Wire (`shared/session/ws`),
 * ohne den strengeren Contracts-Union-Typ zu erzwingen (T101.23).
 */
export type SessionEvent = {
  seq: number;
  ts: string;
  sessionId: string;
  type: string;
  summary: string;
  payload: Record<string, unknown>;
  blobRef: string | null;
  /** BUG-0471: eine Nachricht aus mehreren Abschnitten (`assistantMessages`) — `seq` ihres letzten Abschnitts. */
  endSeq?: number;
  tokensEst?: number;
  usageQuota?: { windows: { id: string; utilization: number; resetsAt: string }[] };
};
