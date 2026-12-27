import type {
  DiscoveredSession, ToolPermissionPoll, ToolPermissionRequest, EmittedEvent, NormalizedEvent, SessionRecord,
  SteerInput, Ack, DiscoverySource, HubNotification, NotificationAction, PendingOperation, RunEstimate,
  TurnMetric, SessionActivity, SideStatusEndedStory, EvalResult, EvalRunInput, ActivityReport, WsStreamFrames,
} from "@ancientvoid/contracts";
import type { AgentActionKind } from "./approval-flow.ts";
import type { SessionTokenTotals } from "../domain/token-totals.ts";
import type { SteerMeta, SessionCreateOptions } from "../domain/session-state.ts";
import type { GeheimnisGehalten, NotificationDraft, TurnZusammenfassung } from "./ports.ts";
import type { AdapterUsageSnapshot } from "./session-queries.ts";
import type { HandoverLeadInput, HandoverP21Input, HandoverReclaimInput, LeadMoveOutcome, LeadReclaimOutcome } from "./handover-lead.ts";
import type { SecondOpinionProjection } from "../domain/session-links.ts";
import type { SecondOpinionVersand, SecondOpinionVorschau, SecondOpinionWunsch } from "./second-opinion.ts";
import type { SessionsFacade } from "./sessions-service.ts";
export { INTERNAL_LEAD_MOVE } from "./handover-lead.ts";

/** Öffentliche Operationen ohne Laufzeitzustand und interne Use Cases. */
export interface SessionsApi extends SessionsFacade {
  create(spec: unknown, actor?: string, options?: SessionCreateOptions): Promise<SessionRecord>;
  stop(sessionId: string, actor?: string): Promise<Ack>;
  steer(sessionId: string, input: SteerInput, actor?: string, meta?: SteerMeta): Promise<Ack>;
  subscribe(sessionId: string, cb: (events: NormalizedEvent[]) => void): () => void;
  subscribeFrames(sessionId: string, cb: (frames: WsStreamFrames) => void): () => void;
  getAdapterUsage(adapterId: string): AdapterUsageSnapshot | null;
  list(): SessionRecord[];
  sessionCounts(): { live: number; total: number; byStatus: Record<string, number>; };
  discover(sources?: readonly DiscoverySource[], cursor?: number, limit?: number, query?: { q?: string; adapter?: string; }): Promise<{ items: DiscoveredSession[]; nextCursor: number | null; }>;
  hasLiveWorker(sessionId: string): Promise<boolean>;
  require(sessionId: string): SessionRecord;
  get(sessionId: string): SessionRecord | undefined;
  openActivities(sessionId: string): SessionActivity[];
  /** ADR-0161: beendete Nebenläufe mit Ergebnis und Dauer, bis ein neuer beginnt (EPIC-P123 T123.7). */
  endedActivities(sessionId: string): readonly SideStatusEndedStory[];
  workdirOf(sessionId: string): string | undefined;
  recordHubEvents(sessionId: string, events: EmittedEvent[]): Promise<boolean>;
  onNotification(listener: (n: HubNotification) => unknown): void;
  notifications(afterId?: number, limit?: number): { items: HubNotification[]; lastId: number; };
  pushNotification(sessionId: string, draft: NotificationDraft, action?: NotificationAction | null): HubNotification | null;
  pushHubNotification(draft: NotificationDraft): HubNotification;
  applyApprovedSteer(approvalId: string, decidedByLabel?: string): Promise<Ack>;
  requestBudgetTopUp(sessionId: string, newBudgetUsd: number, reason?: string, actor?: string): Promise<Ack & { approvalId?: string; }>;
  recordApprovalDecision(sessionId: string, approvalId: string, action: string, status: "approved" | "rejected", decidedByLabel: string, withoutPasskey?: boolean): Promise<void>;
  applyApprovedBudgetTopUp(approvalId: string, decidedByLabel?: string): Promise<Ack>;
  operation(id: string): PendingOperation | undefined;
  secretHold(input: unknown): GeheimnisGehalten | null;
  saveArtifact(sessionId: string, path: string, actor?: string): Promise<Ack & { attachmentId?: string; }>;
  requestAgentAction(kind: AgentActionKind, sessionId: string | null, payload: Record<string, unknown>, actor: string): Promise<Ack & { approvalId?: string; }>;
  applyApproved(approvalId: string, decidedByLabel?: string): Promise<Ack>;
  requestToolPermission(sessionId: string, req: ToolPermissionRequest): Promise<{ ok: true; id: string; } | { ok: false; detail: string; }>;
  answerToolQuestion(id: string, answers: Record<string, string>): boolean;
  pollToolPermission(sessionId: string, id: string): Promise<ToolPermissionPoll | undefined>;
  applyBudgetTopUp(sessionId: string, newBudgetUsd: number, actor?: string): Promise<Ack>;
  /** ADR-0162: „erledigt“ setzen und aufheben; ein Agentenversuch kommt ins Journal. */
  setDone(sessionId: string, done: boolean, actor?: string): Promise<SessionRecord>;
  noteDoneAttempt(sessionId: string, actor: string): Promise<void>;
  tail(sessionId: string, afterSeq: number, limit?: number): Promise<NormalizedEvent[]>;
  sessionOrigin(record: SessionRecord): Promise<string | null>;
  tokenTotals(sessionId: string, pageSize?: number): Promise<SessionTokenTotals & { lastSeq: number; }>;
  readBlob(sessionId: string, hash: string): Promise<Buffer>;
  writeBlobRef(sessionId: string, data: string | Uint8Array): Promise<string>;
  handoverDraft(sessionId: string): Promise<{ prompt: string; adapter: string; model: string | null; reason: { category: string; title: string; detail: string; } | null; }>;
  secondOpinionPreview(sessionId: string, wunsch: SecondOpinionWunsch, actor: string): Promise<SecondOpinionVorschau>;
  secondOpinionSend(sessionId: string, wunsch: SecondOpinionWunsch, actor: string, consent: string): Promise<SecondOpinionVersand>;
  secondOpinionLinks(sessionId: string): Promise<SecondOpinionProjection>;
  secondOpinionAbort(sessionId: string, requestId: string, actor: string): Promise<SecondOpinionVersand>;
  subscribeLive(sessionId: string, cb: (events: NormalizedEvent[]) => void): () => void;
  backfillTurnMetrics(): Promise<number>;
  runEstimate(sessionId: string): RunEstimate | null;
  turnMetrics(sessionId: string): TurnMetric[];
  turnMetricsSummary(): TurnZusammenfassung[];
  evaluation(sessionId: string): Promise<EvalResult | null>;
  listEvaluations(): Promise<EvalResult[]>;
  recordEvaluation(sessionId: string, input: EvalRunInput): Promise<EvalResult>;
  activity(sessionId: string, activity: ActivityReport): Promise<Ack>;
  registerActivity(sessionId: string, label: string, source?: string): Promise<{ id: string; } | null>;
  endActivity(sessionId: string, id: string, code?: number): Promise<boolean>;
  handover(sessionId: string, input: HandoverP21Input, actor?: string, options?: { allowSecrets?: boolean }): Promise<SessionRecord>;
  handover(sessionId: string, input: HandoverLeadInput, actor?: string, options?: { allowSecrets?: boolean }): Promise<void | LeadMoveOutcome>;
  handover(sessionId: string, input: HandoverReclaimInput, actor?: string): Promise<LeadReclaimOutcome>;
}
