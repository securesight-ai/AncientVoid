/**
 * EPIC-P112 T112.52 — Sessions-Kernel ohne Vererbungskette (N7=0, N11≤400).
 * Zustand: SessionLaufzeit; Emit/Turn/Events als Kollaborateure.
 */
import type {
  PromptAttachment, ToolPermissionPoll, ToolPermissionRequest,
  AdapterContext, EmittedEvent, HubLogger, HubMetrics, NormalizedEvent, SessionRecord, SessionSpec,
  SessionStatus, SteerInput, Ack, WorkerRunner, ReportingSink, DiscoverySource,
  HubNotification, NotificationAction, PendingOperation, RunEstimate,
  TurnMetric, MainSyncSettings, AccessState, SessionActivity, EvalResult, EvalRunInput,
  ActivityReport, WsStreamFrames,
} from "@ancientvoid/contracts";
import { isLoopAdapter } from "@ancientvoid/contracts";
import type { ApprovalFlow, AgentActionKind } from "./approval-flow.ts";
import type { BudgetGuard } from "../domain/budget-guard.ts";
import type { ToolPermissions } from "./tool-permissions.ts";
import type { SessionQueue } from "../domain/session-queue.ts";
import type { SessionTokenTotals } from "../domain/token-totals.ts";
import type {
  SteerMeta, LiveSession, SessionCreateOptions,
} from "../domain/session-state.ts";
import type { TurnChoiceInput } from "../domain/turn-choice.ts";
import type {
  AccessHinweise, AdapterContextFactory, AdapterPort, ArtifactSammler, EventLog, EventRedactor,
  GeheimnisGehalten, InferenzPforte, NotificationDraft, NotificationRepository, SessionCollaborators,
  SessionRepository, SessionsDb, TitleModelConfig, TurnMesswerte, TurnZusammenfassung,
} from "./ports.ts";
import type {
  ApprovalGate, CheckoutLeases, ManifestZustimmungen, OperationsJournal, Workplace,
  WorkspaceDienste, WorkspaceLaufzeit, WorktreeBasis,
} from "./workspace-ports.ts";
import type { SessionQueries, AdapterUsageSnapshot } from "./session-queries.ts";
import type { SessionLaufzeit } from "./session-laufzeit.ts";
import type { SessionNotifications } from "./session-notifications.ts";
import type { SessionMetrics } from "./session-metrics.ts";
import type { SessionArtifacts } from "./session-artifacts.ts";
import type { SessionTitles } from "./session-titles.ts";
import type { SessionsOptions } from "./sessions-options.ts";
import type { SessionSteer } from "./session-steer.ts";
import type { SessionQueueFlow } from "./session-queue-flow.ts";
import type { SessionHandover } from "./handover-session.ts";
import type { HandoverLeadInput, HandoverP21Input, HandoverProgram, HandoverReclaimInput, LeadMoveOutcome, LeadReclaimOutcome } from "./handover-lead.ts";
import type { LeadMove } from "./handover-move.ts";
import type { LeadRecover } from "./lead-recover.ts";
import { createLeadStand, foldLeadStand, type SecondOpinionProjection } from "../domain/session-links.ts";
import { leadRefusal, type LeadGuard, type LeadGuardContext } from "./lead-guard.ts";
import type { SessionInterruption } from "./session-interruption.ts";
import type { SessionRecovery } from "./session-recovery.ts";
import type { SessionActivities } from "./session-activity.ts";
import type { SessionEmit } from "./session-emit.ts";
import type { SessionTurn } from "./session-turn.ts";
import type { SessionEvents } from "./session-events.ts";
import type { SessionRules } from "./session-rules.ts";
import { SecondOpinionRefused, type SessionSecondOpinion, type SecondOpinionVersand, type SecondOpinionVorschau, type SecondOpinionWunsch } from "./second-opinion.ts";
import type { IsolatedTargetStart, IsolatedTargetStarter } from "./isolated-target.ts";
import type { SecondOpinionLife } from "./second-opinion-life.ts";
import type { SecondOpinionRequest } from "@ancientvoid/contracts";

export type { SessionsOptions } from "./sessions-options.ts";
export type { AdapterUsageSnapshot } from "./session-queries.ts";

/** Hooks die die Fassade nach dem Kernel-Bau bindet (kein extends, T112.52). */
export interface SessionRuntimeHost {
  automaticResume(session: LiveSession): Promise<Ack>;
  dispatchDigest(session: LiveSession): void;
  inferenzEndpoint(session: LiveSession): string | null;
  scheduleDrain(sessionId: string): void;
  parkFor(session: LiveSession, reason: SessionRecord["parkReason"], actor?: string): Promise<void>;
  emitPrompt(session: LiveSession, text: string, actor?: string, attachments?: readonly PromptAttachment[]): Promise<void>;
  withAttachments<T extends { text: string; attachments?: PromptAttachment[] | undefined }>(session: LiveSession, input: T): T;
  continueStopped(session: LiveSession, input: Extract<SteerInput, { kind: "prompt" }>, actor?: string): Promise<Ack>;
  /** EPIC-P117 T117.4: die freigegebene Einmalwahl läuft in der Session-Kette durch denselben Prompt-Pfad. */
  approvedTurnChoice(session: LiveSession, input: TurnChoiceInput, actor: string | undefined, approvalId: string): Promise<Ack>;
  create(spec: unknown, actor?: string, options?: SessionCreateOptions): Promise<SessionRecord>;
  stop(sessionId: string, actor?: string): Promise<Ack>;
  steer(sessionId: string, input: SteerInput, actor?: string, meta?: SteerMeta): Promise<Ack>;
  resolveWorkspaceSetup(op: PendingOperation, decidedByLabel?: string): Promise<Ack>;
  openStopped(sessionId: string): LiveSession | undefined;
  /** EPIC-P117 T117.14: die Wege des Führungswechsels an Ziel und Archiv (ADR-0155 §4). */
  launchAdapter(session: LiveSession, startSpec: SessionSpec, options?: LeadGuardContext): Promise<Ack>;
  archive(sessionId: string, archived: boolean, actor?: string): Promise<SessionRecord>;
  claimDirectCheckout(session: LiveSession): string | null;
  gateWorkspace(session: LiveSession, baseSha: string, startSpec: SessionSpec, actor?: string): Promise<boolean>;
  failWorkspace(session: LiveSession, manifestHash: string | null, baseSha: string, failure: { step: string; kind: string; exitCode?: number; detail?: string; logBlobRef: string | null }): Promise<void>;
  canDrain(session: LiveSession): boolean;
  gebeInferenzFrei(session: LiveSession): void;
}

/** Session records, worker context and event projection — concrete, Host nach Bindung. */
export class SessionRuntime {
  /** Gesetzt von createSessionsService nach UC-Verdrahtung. */
  host!: SessionRuntimeHost;
  emitUC!: SessionEmit;
  turnUC!: SessionTurn;
  eventsUC!: SessionEvents;
  rules!: SessionRules;

  automaticResume(session: LiveSession): Promise<Ack> { return this.host.automaticResume(session); }
  dispatchDigest(session: LiveSession): void { this.host.dispatchDigest(session); }
  inferenzEndpoint(session: LiveSession): string | null { return this.host.inferenzEndpoint(session); }
  scheduleDrain(sessionId: string): void { this.host.scheduleDrain(sessionId); }
  parkFor(session: LiveSession, reason: SessionRecord["parkReason"], actor?: string): Promise<void> {
    return this.host.parkFor(session, reason, actor);
  }
  emitPrompt(session: LiveSession, text: string, actor?: string, attachments?: readonly PromptAttachment[]): Promise<void> {
    return this.host.emitPrompt(session, text, actor, attachments);
  }
  withAttachments<T extends { text: string; attachments?: PromptAttachment[] | undefined }>(session: LiveSession, input: T): T {
    return this.host.withAttachments(session, input);
  }
  continueStopped(session: LiveSession, input: Extract<SteerInput, { kind: "prompt" }>, actor?: string): Promise<Ack> {
    return this.host.continueStopped(session, input, actor);
  }
  create(spec: unknown, actor?: string, options?: SessionCreateOptions): Promise<SessionRecord> {
    return this.host.create(spec, actor, options);
  }
  approvedTurnChoice(session: LiveSession, input: TurnChoiceInput, actor: string | undefined, approvalId: string): Promise<Ack> {
    return this.host.approvedTurnChoice(session, input, actor, approvalId);
  }
  stop(sessionId: string, actor?: string): Promise<Ack> { return this.host.stop(sessionId, actor); }
  steer(sessionId: string, input: SteerInput, actor?: string, meta?: SteerMeta): Promise<Ack> {
    return this.host.steer(sessionId, input, actor, meta);
  }
  resolveWorkspaceSetup(op: PendingOperation, decidedByLabel?: string): Promise<Ack> {
    return this.host.resolveWorkspaceSetup(op, decidedByLabel);
  }
  openStopped(sessionId: string): LiveSession | undefined { return this.host.openStopped(sessionId); }
  launchAdapter(session: LiveSession, startSpec: SessionSpec, options?: LeadGuardContext): Promise<Ack> {
    return this.host.launchAdapter(session, startSpec, options);
  }
  archive(sessionId: string, archived: boolean, actor?: string): Promise<SessionRecord> { return this.host.archive(sessionId, archived, actor); }
  claimDirectCheckout(session: LiveSession): string | null { return this.host.claimDirectCheckout(session); }
  gateWorkspace(session: LiveSession, baseSha: string, startSpec: SessionSpec, actor?: string): Promise<boolean> {
    return this.host.gateWorkspace(session, baseSha, startSpec, actor);
  }
  /**
   * EPIC-P117 T117.14: der Führungswächter (ADR-0155 §4). Der Stand einer Session wird einmal je
   * Laufzeitobjekt aus dem Journal gelesen (K7) und folgt dann jedem Emit; ein `moving` ohne laufenden
   * Wechsel ist ein Rest nach Absturz und wird ausgeglichen, bevor er gilt.
   */
  async ensureLead(session: LiveSession): Promise<void> {
    if (session.lead !== undefined) return;
    session.lead = foldLeadStand(createLeadStand(), await this.store.replay(session.record.id));
    if (session.lead.state === "moving" && !this.leadMoveUC.isMoving(session.record.id)) await this.leadRecoverUC.settle(session.record.id);
  }
  leadRefusal(session: LiveSession, options: LeadGuardContext = {}): string | null {
    return leadRefusal(session.lead, { targetMissing: (id) => this.get(id) === undefined, ...options });
  }
  failWorkspace(session: LiveSession, manifestHash: string | null, baseSha: string, failure: { step: string; kind: string; exitCode?: number; detail?: string; logBlobRef: string | null }): Promise<void> {
    return this.host.failWorkspace(session, manifestHash, baseSha, failure);
  }
  canDrain(session: LiveSession): boolean { return this.host.canDrain(session); }
  gebeInferenzFrei(session: LiveSession): void { this.host.gebeInferenzFrei(session); }

  laufzeit!: SessionLaufzeit;
  notificationsUC!: SessionNotifications;
  handoverUC!: SessionHandover;
  /** EPIC-P117 T117.9: gesetzt, wenn `SessionsOptions.secondOpinion` die Häfen bringt — sonst antworten die Routen 501. */
  secondOpinionUC: SessionSecondOpinion | undefined;
  /** EPIC-P117 T117.10: gesetzt wie `secondOpinionUC` — sonst antwortet `startIsolatedTarget` 501. */
  isolatedTargetUC: IsolatedTargetStarter | undefined;
  /** EPIC-P117 T117.11: der Lebenszyklus der Zweitmeinung — gesetzt wie `secondOpinionUC`. */
  secondOpinionLifeUC: SecondOpinionLife | undefined;
  metricsUC!: SessionMetrics;
  artifactsUC!: SessionArtifacts;
  titlesUC!: SessionTitles;
  interruption!: SessionInterruption;
  autoResumeInterrupted!: boolean;
  uncertainQueue!: Set<string>;
  frameSubscribers!: Map<string, Set<(frames: WsStreamFrames) => void>>;
  recovery!: SessionRecovery;
  leadMoveUC!: LeadMove;
  leadRecoverUC!: LeadRecover;
  /** EPIC-P117 T117.14: der Führungswächter als Hafen für Steer, Öffnen, Fortsetzen, Freigabe und Start. */
  readonly leadGuard: LeadGuard = {
    guard: (session, options) => this.ensureLead(session).then(() => this.leadRefusal(session, options ?? {})),
    refusal: (session, options) => this.leadRefusal(session, options),
  };
  activityTracker!: SessionActivities;
  steerUC!: SessionSteer;
  queueFlowUC!: SessionQueueFlow;
  live!: Map<string, LiveSession>;
  usageByAdapter!: Map<string, AdapterUsageSnapshot>;
  queries!: SessionQueries;
  flow!: ApprovalFlow;
  operationStore!: OperationsJournal;
  tools: ToolPermissions | undefined;
  budget!: BudgetGuard;
  artifacts: ArtifactSammler | undefined;
  collaborators!: SessionCollaborators;
  accessNotices: AccessHinweise | undefined;
  accessFile: { state(): AccessState } | undefined;
  accessCommand: string | undefined;
  steerQueue!: Map<string, Promise<void>>;
  inFlightInputs!: Map<string, Set<string>>;
  steerWaitMs!: number;
  automaticCompaction!: () => boolean;

  db!: SessionsDb;
  store!: EventLog;
  registry!: AdapterPort;
  runner!: WorkerRunner;
  repo!: SessionRepository; notificationRepo!: NotificationRepository;
  worktrees: Workplace | undefined;
  workspaces!: WorkspaceLaufzeit;
  workspaceServices!: WorkspaceDienste;
  manifestApprovals!: ManifestZustimmungen;
  checkoutLeases!: CheckoutLeases;
  approvals: ApprovalGate | undefined;
  workspaceApprovals: ApprovalGate | undefined;
  recoveryBudgetMs!: number;
  mirrorDataDir!: string;
  defaultPermissionMode!: string | null;
  mainSyncSettings: ((projectPath: string) => MainSyncSettings) | undefined;
  queue!: SessionQueue;
  pforte: InferenzPforte | undefined;
  recordingEvaluations!: Set<string>;
  turnMetricStore!: TurnMesswerte;
  titleModel: TitleModelConfig | undefined;
  draining!: Set<string>;
  reportingSinks!: ReportingSink[];
  redactEvent!: EventRedactor;
  injectedMakeContext: AdapterContextFactory | undefined;
  sessionSummary!: SessionsOptions["sessionSummary"];
  logger!: HubLogger;
  metrics: HubMetrics | undefined;
  heartbeatTimer!: NodeJS.Timeout;

  get shuttingDown(): boolean { return this.laufzeit.shuttingDown; }
  set shuttingDown(value: boolean) { this.laufzeit.shuttingDown = value; }
  get heartbeatRunning(): boolean { return this.laufzeit.heartbeatRunning; }
  set heartbeatRunning(value: boolean) { this.laufzeit.heartbeatRunning = value; }

  /** Felder setzt `bootstrapSessionRuntime` (kein Import-Zyklus Kernel↔Bootstrap). */
  constructor(_opts?: SessionsOptions) {}

  /** Exposed for tests — overridden by createSessionsService with SessionHeartbeat. */
  async runHeartbeatImpl(): Promise<void> {
    /* bound in createSessionsService */
  }

  subscribe(sessionId: string, cb: (events: NormalizedEvent[]) => void): () => void {
    return this.eventsUC.subscribe(sessionId, cb);
  }
  subscribeFrames(sessionId: string, cb: (frames: WsStreamFrames) => void): () => void {
    return this.eventsUC.subscribeFrames(sessionId, cb);
  }
  getAdapterUsage(adapterId: string): AdapterUsageSnapshot | null { return this.queries.getAdapterUsage(adapterId); }
  list(): SessionRecord[] { return this.queries.list(); }
  sessionCounts(): { live: number; total: number; byStatus: Record<string, number> } { return this.queries.sessionCounts(); }
  async discover(sources: readonly DiscoverySource[] = [], cursor = 0, limit = 50, query: { q?: string; adapter?: string } = {}) {
    return this.queries.discover(sources, cursor, limit, query);
  }
  async hasLiveWorker(sessionId: string): Promise<boolean> { return this.queries.hasLiveWorker(sessionId); }
  get(sessionId: string): SessionRecord | undefined { return this.queries.get(sessionId); }
  openActivities(sessionId: string): SessionActivity[] { return this.queries.openActivities(sessionId); }
  workdirOf(sessionId: string): string | undefined { return this.queries.workdirOf(sessionId); }
  async recordHubEvents(sessionId: string, events: EmittedEvent[]): Promise<boolean> {
    return this.eventsUC.recordHubEvents(sessionId, events);
  }
  require(sessionId: string): SessionRecord { return this.queries.require(sessionId); }
  get notificationListeners(): Array<(n: HubNotification) => unknown> { return this.notificationsUC.listeners; }
  onNotification(listener: (n: HubNotification) => unknown): void { this.notificationsUC.onNotification(listener); }
  notifications(afterId = 0, limit = 50) { return this.notificationsUC.notifications(afterId, limit); }
  pushNotification(sessionId: string, draft: NotificationDraft, action?: NotificationAction | null) {
    return this.notificationsUC.pushNotification(sessionId, draft, action);
  }
  pushHubNotification(draft: NotificationDraft): HubNotification { return this.notificationsUC.pushHubNotification(draft); }
  storeNotification(sessionId: string, draft: NotificationDraft, action?: NotificationAction | null): HubNotification {
    return this.notificationsUC.storeNotification(sessionId, draft, action);
  }
  applyApprovedSteer(approvalId: string, decidedByLabel?: string): Promise<Ack> {
    return this.flow.applyApprovedSteer(approvalId, decidedByLabel);
  }
  requestBudgetTopUp(sessionId: string, newBudgetUsd: number, reason?: string, actor?: string) {
    return this.flow.requestBudgetTopUp(sessionId, newBudgetUsd, reason, actor);
  }
  recordApprovalDecision(sessionId: string, approvalId: string, action: string, status: "approved" | "rejected", decidedByLabel: string) {
    return this.flow.recordApprovalDecision(sessionId, approvalId, action, status, decidedByLabel);
  }
  applyApprovedBudgetTopUp(approvalId: string, decidedByLabel?: string): Promise<Ack> {
    return this.flow.applyApprovedBudgetTopUp(approvalId, decidedByLabel);
  }
  operation(id: string): PendingOperation | undefined { return this.flow.operation(id); }
  secretHold(input: unknown): GeheimnisGehalten | null {
    return this.accessFile ? this.collaborators.access.secretHold(this.accessFile.state().path, input) : null;
  }
  withAccessHint(session: LiveSession, typed: string, delivered: string): string {
    // T117.10: eine technische Einmal-Session bekommt ihren Prompt wortgleich — ohne Zugriffshinweis.
    if (!this.accessFile || !this.accessCommand || session.accessHinted || session.technical === true || isLoopAdapter(session.record.adapter)) return delivered;
    if (!typed.trim() || typed.trimStart().startsWith("/")) return delivered;
    const hint = this.collaborators.access.accessHint(this.accessFile.state(), this.accessCommand);
    if (!hint) return delivered;
    session.accessHinted = true;
    return `${delivered}\n\n${hint}`;
  }
  async saveArtifact(sessionId: string, path: string, actor?: string) { return this.artifactsUC.saveArtifact(sessionId, path, actor); }
  appendCold(record: SessionRecord, kind: string, payload: Record<string, unknown>): Promise<void> {
    return this.emitUC.appendCold(record, kind, payload);
  }
  requestAgentAction(kind: AgentActionKind, sessionId: string | null, payload: Record<string, unknown>, actor: string) {
    return this.flow.requestAgentAction(kind, sessionId, payload, actor);
  }
  applyApproved(approvalId: string, decidedByLabel?: string): Promise<Ack> { return this.flow.applyApproved(approvalId, decidedByLabel); }
  requestToolPermission(sessionId: string, req: ToolPermissionRequest) {
    return this.tools ? this.tools.request(sessionId, req) : Promise.resolve({ ok: false as const, detail: "tool permissions not enabled" });
  }
  answerToolQuestion(id: string, answers: Record<string, string>): boolean { return this.tools?.answerQuestion(id, answers) ?? false; }
  pollToolPermission(sessionId: string, id: string): Promise<ToolPermissionPoll | undefined> {
    return this.tools ? this.tools.poll(sessionId, id) : Promise.resolve(undefined);
  }
  applyBudgetTopUp(sessionId: string, newBudgetUsd: number, actor?: string): Promise<Ack> {
    return this.budget.applyBudgetTopUp(sessionId, newBudgetUsd, actor);
  }
  async tail(sessionId: string, afterSeq: number, limit?: number) { return this.queries.tail(sessionId, afterSeq, limit); }
  async sessionOrigin(record: SessionRecord) { return this.metricsUC.sessionOrigin(record); }
  async tokenTotals(sessionId: string, pageSize = 1000): Promise<SessionTokenTotals & { lastSeq: number }> {
    return this.queries.tokenTotals(sessionId, pageSize);
  }
  async readBlob(sessionId: string, hash: string): Promise<Buffer> { return this.queries.readBlob(sessionId, hash); }
  async writeBlobRef(sessionId: string, data: string | Uint8Array): Promise<string> {
    return this.queries.writeBlobRef(sessionId, data);
  }
  async handoverDraft(sessionId: string) { return this.handoverUC.draft(sessionId); }
  handover(sessionId: string, input: HandoverP21Input, actor?: string, options?: { allowSecrets?: boolean }): Promise<SessionRecord>;
  /** EPIC-P117 T117.13: der manuelle Führungswechsel (ADR-0155 §4) — er legt keine Session an, das Ziel bestimmt T117.14. */
  handover(sessionId: string, input: HandoverLeadInput, actor?: string, options?: { allowSecrets?: boolean }): Promise<void | LeadMoveOutcome>;
  /** EPIC-P117 T117.14: `lead: "reclaim"` — die Quelle holt die Führung zurück. */
  handover(sessionId: string, input: HandoverReclaimInput, actor?: string): Promise<LeadReclaimOutcome>;
  async handover(sessionId: string, input: HandoverProgram, actor?: string, options: { allowSecrets?: boolean } = {}): Promise<SessionRecord | LeadMoveOutcome | LeadReclaimOutcome | void> {
    return this.handoverUC.execute(sessionId, input, actor, options);
  }
  /** EPIC-P117 T117.9: Vorschau und Versand der Zweitmeinung (ADR-0155 §3) — ohne Häfen laut 501, nie stillos. */
  async secondOpinionPreview(sessionId: string, wunsch: SecondOpinionWunsch, actor: string): Promise<SecondOpinionVorschau> {
    return this.zweitmeinung().preview(sessionId, wunsch, actor);
  }
  secondOpinionSend(sessionId: string, wunsch: SecondOpinionWunsch, actor: string, consent: string): Promise<SecondOpinionVersand> {
    return this.zweitmeinung().send(sessionId, wunsch, actor, consent);
  }
  private zweitmeinung(): SessionSecondOpinion {
    if (!this.secondOpinionUC) {
      throw new SecondOpinionRefused(501, { error: "second_opinion_not_wired", detail: "Zweitmeinung ist an diesem Hub nicht eingerichtet (SessionsOptions.secondOpinion fehlt)." });
    }
    return this.secondOpinionUC;
  }
  /** EPIC-P117 T117.10: startet das isolierte Ziel einer Zweitmeinung (ADR-0155 §3) — die Ziel-Session oder ein gemeldeter Fehler; ohne Häfen laut 501. */
  async startIsolatedTarget(source: SessionRecord, request: SecondOpinionRequest, prompt: string, actor?: string, optionen?: { nurOffen?: boolean }): Promise<IsolatedTargetStart> {
    if (!this.isolatedTargetUC) {
      throw new SecondOpinionRefused(501, { error: "second_opinion_not_wired", detail: "Zweitmeinung ist an diesem Hub nicht eingerichtet (SessionsOptions.secondOpinion fehlt)." });
    }
    return this.isolatedTargetUC.start(source, request, prompt, actor, optionen);
  }
  /** EPIC-P117 T117.11: die Aufträge der Quelle (Lesen, Policy `read`). */
  secondOpinionLinks(sessionId: string): Promise<SecondOpinionProjection> { return this.zweitmeinung().projection(sessionId); }
  /** EPIC-P117 T117.11: nur diesen Auftrag abbrechen (ADR-0155 §3 „Lebenszyklus") — die Quelle bleibt unberührt. */
  secondOpinionAbort(sessionId: string, requestId: string, actor: string): Promise<SecondOpinionVersand> { return this.zweitmeinung().abort(sessionId, requestId, actor); }
  /** EPIC-P117 T117.11: benachrichtigt über jedes neue Ereignis einer lebenden Session — öffnet nichts, startet nichts. */
  subscribeLive(sessionId: string, cb: (events: NormalizedEvent[]) => void): () => void {
    const live = this.live.get(sessionId);
    if (!live) return () => undefined;
    live.subscribers.add(cb);
    return () => live.subscribers.delete(cb);
  }
  async backfillTurnMetrics(): Promise<number> { return this.queries.backfillTurnMetrics(); }
  runEstimate(sessionId: string): RunEstimate | null { return this.queries.runEstimate(sessionId); }
  turnMetrics(sessionId: string): TurnMetric[] { return this.queries.turnMetrics(sessionId); }
  turnMetricsSummary(): TurnZusammenfassung[] { return this.queries.turnMetricsSummary(); }
  evaluation(sessionId: string): Promise<EvalResult | null> { return this.metricsUC.evaluation(sessionId); }
  async listEvaluations(): Promise<EvalResult[]> { return this.metricsUC.listEvaluations(); }
  async recordEvaluation(sessionId: string, input: EvalRunInput): Promise<EvalResult> {
    return this.metricsUC.recordEvaluation(sessionId, input);
  }
  makeContext(session: LiveSession): AdapterContext { return this.turnUC.makeContext(session); }
  defaultMakeContext(session: LiveSession): AdapterContext { return this.turnUC.defaultMakeContext(session); }
  emitEvents(session: LiveSession, emitted: EmittedEvent[]): Promise<void> { return this.emitUC.emitEvents(session, emitted); }
  healWaitingApproval(session: LiveSession, afterRestart: boolean): Promise<void> {
    return this.emitUC.healWaitingApproval(session, afterRestart);
  }
  async requestFocusTitle(sessionId: string): Promise<string | null> { return this.titlesUC.requestFocusTitle(sessionId); }
  emitMainSyncBaseEvent(session: LiveSession, base: WorktreeBasis): Promise<void> {
    return this.emitUC.emitMainSyncBaseEvent(session, base);
  }
  emitSystem(session: LiveSession, kind: string, payload: Record<string, unknown>): Promise<void> {
    return this.emitUC.emitSystem(session, kind, payload);
  }
  dropOrphanedTools(session: LiveSession): Promise<void> { return this.turnUC.dropOrphanedTools(session); }
  activity(sessionId: string, activity: ActivityReport): Promise<Ack> {
    return this.turnUC.activity(sessionId, activity);
  }
  registerActivity(sessionId: string, label: string, source = "external") {
    return this.turnUC.registerActivity(sessionId, label, source);
  }
  endActivity(sessionId: string, id: string, code = 0): Promise<boolean> {
    return this.turnUC.endActivity(sessionId, id, code);
  }
  setStatus(session: LiveSession, status: SessionStatus): Promise<void> { return this.emitUC.setStatus(session, status); }
  persist(record: SessionRecord): void { this.emitUC.persist(record); }
  hasSeenInput(sessionId: string, inputId: string): boolean { return this.steerUC.hasSeenInput(sessionId, inputId); }
  commitSteerMeta(session: LiveSession, meta: SteerMeta | undefined): void { this.steerUC.commitSteerMeta(session, meta); }
}
