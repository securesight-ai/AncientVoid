/**
 * EPIC-P112 T112.52 / T112.128 — der Sessions-Kern: die Operationen über fertig gebauten Use Cases.
 * Gebaut wird er in `composition/session-kernel.ts`; Zustand hält nur `SessionLaufzeit`.
 */
import type {
  PromptAttachment, ToolPermissionPoll, ToolPermissionRequest, AdapterContext, EmittedEvent,
  NormalizedEvent, SessionRecord, SessionSpec, SessionStatus, SteerInput, Ack, DiscoverySource,
  HubNotification, NotificationAction, PendingOperation, RunEstimate, TurnMetric, AccessState,
  SessionActivity, SideStatusEndedStory, EvalResult, EvalRunInput, ActivityReport, WsStreamFrames,
} from "@ancientvoid/contracts";
import { isLoopAdapter } from "@ancientvoid/contracts";
import type { SessionApprovals } from "./session-approvals.ts";
import type { ApprovalFlow, AgentActionKind } from "./approval-flow.ts";
import type { SessionTokenTotals } from "../domain/token-totals.ts";
import type {
  SteerMeta, LiveSession, SessionCreateOptions,
} from "../domain/session-state.ts";
import type { TurnChoiceInput } from "../domain/turn-choice.ts";
import type { AccessVorschlaege, EventLog, GeheimnisGehalten, NotificationDraft, SessionCollaborators, TurnZusammenfassung } from "./ports.ts";
import type { WorktreeBasis } from "./workspace-ports.ts";
import type { SessionQueries, AdapterUsageSnapshot } from "./session-queries.ts";
import type { SessionLaufzeit } from "./session-laufzeit.ts";
import type { SessionNotifications } from "./session-notifications.ts";
import type { SessionMetrics } from "./session-metrics.ts";
import type { SessionArtifacts } from "./session-artifacts.ts";
import type { SessionTitles } from "./session-titles.ts";
import type { SessionSteer } from "./session-steer.ts";
import type { SessionQueueFlow } from "./session-queue-flow.ts";
import type { SessionHandover } from "./handover-session.ts";
import type { HandoverLeadInput, HandoverP21Input, HandoverProgram, HandoverReclaimInput, LeadMoveOutcome, LeadReclaimOutcome } from "./handover-lead.ts";
import type { LeadMove } from "./handover-move.ts";
import type { LeadRecover } from "./lead-recover.ts";
import { createLeadStand, foldLeadStand, type SecondOpinionProjection } from "../domain/session-links.ts";
import { leadRefusal, type LeadGuard, type LeadGuardContext } from "./lead-guard.ts";
import type { SessionEmit } from "./session-emit.ts";
import type { SessionTurn } from "./session-turn.ts";
import type { SessionEvents } from "./session-events.ts";
import type { SessionRules } from "./session-rules.ts";
import { SecondOpinionRefused, type SessionSecondOpinion, type SecondOpinionVersand, type SecondOpinionVorschau, type SecondOpinionWunsch } from "./second-opinion.ts";
import type { IsolatedTargetStart, IsolatedTargetStarter } from "./isolated-target.ts";
import type { SecondOpinionRequest } from "@ancientvoid/contracts";

export type { AdapterUsageSnapshot } from "./session-queries.ts";

/** Use Cases, die erst nach dem Kern entstehen und ihn selbst brauchen. Die Composition löst sie beim Aufruf auf. */
export interface SessionRuntimeHost {
  readonly events: SessionEvents;
  readonly approvals: SessionApprovals;
  readonly steerUC: SessionSteer;
  readonly queueFlow: SessionQueueFlow;
  runHeartbeat(): Promise<void>;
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

/** Die fertigen Bausteine des Kerns. Die Composition baut sie und übergibt sie im Konstruktor (T112.128). */
export interface SessionRuntimeParts {
  readonly laufzeit: SessionLaufzeit;
  readonly store: EventLog;
  readonly rules: SessionRules;
  readonly queries: SessionQueries;
  readonly flow: ApprovalFlow;
  readonly emitUC: SessionEmit;
  readonly turnUC: SessionTurn;
  readonly notificationsUC: SessionNotifications;
  readonly metricsUC: SessionMetrics;
  readonly artifactsUC: SessionArtifacts;
  readonly titlesUC: SessionTitles;
  readonly handoverUC: SessionHandover;
  readonly leadMoveUC: LeadMove;
  readonly leadRecoverUC: LeadRecover;
  /** EPIC-P117 T117.9: ohne Häfen der Zweitmeinung `undefined` — die Routen antworten 501. */
  readonly secondOpinion: { readonly requests: SessionSecondOpinion; readonly target: IsolatedTargetStarter } | undefined;
  /** Zugangsdatei samt Hinweis an den Agenten (EPIC-P97), falls eingerichtet. */
  readonly access: { readonly file: { state(): AccessState }; readonly command?: string | undefined; readonly proposals?: AccessVorschlaege | undefined } | undefined;
  readonly accessRules: SessionCollaborators["access"];
}

/** Der Kern: eine Fläche über den Bausteinen, ohne eigenen Zustand. */
export class SessionRuntime {
  private readonly host: SessionRuntimeHost;
  private readonly parts: SessionRuntimeParts;

  constructor(host: SessionRuntimeHost, parts: SessionRuntimeParts) {
    this.host = host;
    this.parts = parts;
  }

  get rules(): SessionRules { return this.parts.rules; }
  get steerQueue(): Map<string, Promise<void>> { return this.parts.laufzeit.steerQueue; }

  parkFor(session: LiveSession, reason: SessionRecord["parkReason"], actor?: string): Promise<void> {
    return this.host.parkFor(session, reason, actor);
  }
  emitPrompt(session: LiveSession, text: string, actor?: string, attachments?: readonly PromptAttachment[]): Promise<void> {
    return this.host.emitPrompt(session, text, actor, attachments);
  }
  withAttachments<T extends { text: string; attachments?: PromptAttachment[] | undefined }>(session: LiveSession, input: T): T {
    return this.host.withAttachments(session, input);
  }
  create(spec: unknown, actor?: string, options?: SessionCreateOptions): Promise<SessionRecord> {
    return this.host.create(spec, actor, options);
  }
  stop(sessionId: string, actor?: string): Promise<Ack> { return this.host.stop(sessionId, actor); }
  steer(sessionId: string, input: SteerInput, actor?: string, meta?: SteerMeta): Promise<Ack> {
    return this.host.steer(sessionId, input, actor, meta);
  }
  openStopped(sessionId: string): LiveSession | undefined { return this.host.openStopped(sessionId); }
  archive(sessionId: string, archived: boolean, actor?: string): Promise<SessionRecord> { return this.host.archive(sessionId, archived, actor); }

  /**
   * EPIC-P117 T117.14: der Führungswächter (ADR-0155 §4). Der Stand einer Session wird einmal je
   * Laufzeitobjekt aus dem Journal gelesen (K7) und folgt dann jedem Emit; ein `moving` ohne laufenden
   * Wechsel ist ein Rest nach Absturz und wird ausgeglichen, bevor er gilt.
   */
  private async ensureLead(session: LiveSession): Promise<void> {
    if (session.lead !== undefined) return;
    session.lead = foldLeadStand(createLeadStand(), await this.parts.store.replay(session.record.id));
    if (session.lead.state === "moving" && !this.parts.leadMoveUC.isMoving(session.record.id)) await this.parts.leadRecoverUC.settle(session.record.id);
  }
  private leadRefusal(session: LiveSession, options: LeadGuardContext = {}): string | null {
    return leadRefusal(session.lead, { targetMissing: (id) => this.get(id) === undefined, ...options });
  }

  /** EPIC-P117 T117.14: der Führungswächter als Hafen für Steer, Öffnen, Fortsetzen, Freigabe und Start. */
  readonly leadGuard: LeadGuard = {
    guard: (session, options) => this.ensureLead(session).then(() => this.leadRefusal(session, options ?? {})),
    refusal: (session, options) => this.leadRefusal(session, options),
  };

  runHeartbeatImpl(): Promise<void> { return this.host.runHeartbeat(); }

  subscribe(sessionId: string, cb: (events: NormalizedEvent[]) => void): () => void {
    return this.host.events.subscribe(sessionId, cb);
  }
  subscribeFrames(sessionId: string, cb: (frames: WsStreamFrames) => void): () => void {
    return this.host.events.subscribeFrames(sessionId, cb);
  }
  getAdapterUsage(adapterId: string): AdapterUsageSnapshot | null { return this.parts.queries.getAdapterUsage(adapterId); }
  list(): SessionRecord[] { return this.parts.queries.list(); }
  sessionCounts(): { live: number; total: number; byStatus: Record<string, number> } { return this.parts.queries.sessionCounts(); }
  async discover(sources: readonly DiscoverySource[] = [], cursor = 0, limit = 50, query: { q?: string; adapter?: string } = {}) {
    return this.parts.queries.discover(sources, cursor, limit, query);
  }
  async hasLiveWorker(sessionId: string): Promise<boolean> { return this.parts.queries.hasLiveWorker(sessionId); }
  get(sessionId: string): SessionRecord | undefined { return this.parts.queries.get(sessionId); }
  openActivities(sessionId: string): SessionActivity[] { return this.parts.queries.openActivities(sessionId); }
  endedActivities(sessionId: string): readonly SideStatusEndedStory[] { return this.parts.queries.endedActivities(sessionId); }
  workdirOf(sessionId: string): string | undefined { return this.parts.queries.workdirOf(sessionId); }
  async recordHubEvents(sessionId: string, events: EmittedEvent[]): Promise<boolean> {
    return this.host.events.recordHubEvents(sessionId, events);
  }
  require(sessionId: string): SessionRecord { return this.parts.queries.require(sessionId); }
  onNotification(listener: (n: HubNotification) => unknown): void { this.host.events.onNotification(listener); }
  notifications(afterId = 0, limit = 50) { return this.parts.notificationsUC.notifications(afterId, limit); }
  pushNotification(sessionId: string, draft: NotificationDraft, action?: NotificationAction | null) {
    return this.host.events.pushNotification(sessionId, draft, action);
  }
  pushHubNotification(draft: NotificationDraft): HubNotification { return this.host.events.pushHubNotification(draft); }
  storeNotification(sessionId: string, draft: NotificationDraft, action?: NotificationAction | null): HubNotification {
    return this.parts.notificationsUC.storeNotification(sessionId, draft, action);
  }
  applyApprovedSteer(approvalId: string, decidedByLabel?: string): Promise<Ack> {
    return this.host.approvals.applyApprovedSteer(approvalId, decidedByLabel);
  }
  requestBudgetTopUp(sessionId: string, newBudgetUsd: number, reason?: string, actor?: string) {
    return this.parts.flow.requestBudgetTopUp(sessionId, newBudgetUsd, reason, actor);
  }
  recordApprovalDecision(sessionId: string, approvalId: string, action: string, status: "approved" | "rejected", decidedByLabel: string, withoutPasskey?: boolean) {
    return this.parts.flow.recordApprovalDecision(sessionId, approvalId, action, status, decidedByLabel, withoutPasskey);
  }
  applyApprovedBudgetTopUp(approvalId: string, decidedByLabel?: string): Promise<Ack> {
    return this.parts.flow.applyApprovedBudgetTopUp(approvalId, decidedByLabel);
  }
  operation(id: string): PendingOperation | undefined { return this.parts.flow.operation(id); }
  secretHold(input: unknown): GeheimnisGehalten | null {
    const { access, accessRules } = this.parts;
    return access ? accessRules.secretHold(access.file.state().path, input) : null;
  }
  withAccessHint(session: LiveSession, typed: string, delivered: string): string {
    // T117.10: eine technische Einmal-Session bekommt ihren Prompt wortgleich — ohne Zugriffshinweis.
    const { access, accessRules } = this.parts;
    if (!access?.command || session.accessHinted || session.technical === true || isLoopAdapter(session.record.adapter)) return delivered;
    if (!typed.trim() || typed.trimStart().startsWith("/")) return delivered;
    const hint = accessRules.accessHint(access.file.state(), access.command);
    if (!hint) return delivered;
    session.accessHinted = true;
    return `${delivered}\n\n${hint}`;
  }
  async saveArtifact(sessionId: string, path: string, actor?: string) { return this.parts.artifactsUC.saveArtifact(sessionId, path, actor); }
  appendCold(record: SessionRecord, kind: string, payload: Record<string, unknown>, summary?: string): Promise<void> {
    return this.parts.emitUC.appendCold(record, kind, payload, summary);
  }
  requestAgentAction(kind: AgentActionKind, sessionId: string | null, payload: Record<string, unknown>, actor: string) {
    return this.host.approvals.requestAgentAction(kind, sessionId, payload, actor);
  }
  applyApproved(approvalId: string, decidedByLabel?: string): Promise<Ack> { return this.host.approvals.applyApproved(approvalId, decidedByLabel); }
  requestToolPermission(sessionId: string, req: ToolPermissionRequest) {
    return this.host.approvals.requestToolPermission(sessionId, req);
  }
  answerToolQuestion(id: string, answers: Record<string, string>): boolean { return this.host.approvals.answerToolQuestion(id, answers); }
  pollToolPermission(sessionId: string, id: string): Promise<ToolPermissionPoll | undefined> {
    return this.host.approvals.pollToolPermission(sessionId, id);
  }
  applyBudgetTopUp(sessionId: string, newBudgetUsd: number, actor?: string): Promise<Ack> {
    return this.host.approvals.applyBudgetTopUp(sessionId, newBudgetUsd, actor);
  }
  async tail(sessionId: string, afterSeq: number, limit?: number) { return this.parts.queries.tail(sessionId, afterSeq, limit); }
  async sessionOrigin(record: SessionRecord) { return this.parts.metricsUC.sessionOrigin(record); }
  async tokenTotals(sessionId: string, pageSize = 1000): Promise<SessionTokenTotals & { lastSeq: number }> {
    return this.parts.queries.tokenTotals(sessionId, pageSize);
  }
  async readBlob(sessionId: string, hash: string): Promise<Buffer> { return this.parts.queries.readBlob(sessionId, hash); }
  async writeBlobRef(sessionId: string, data: string | Uint8Array): Promise<string> {
    return this.parts.queries.writeBlobRef(sessionId, data);
  }
  async handoverDraft(sessionId: string) { return this.parts.handoverUC.draft(sessionId); }
  handover(sessionId: string, input: HandoverP21Input, actor?: string, options?: { allowSecrets?: boolean }): Promise<SessionRecord>;
  /** EPIC-P117 T117.13: der manuelle Führungswechsel (ADR-0155 §4) — er legt keine Session an, das Ziel bestimmt T117.14. */
  handover(sessionId: string, input: HandoverLeadInput, actor?: string, options?: { allowSecrets?: boolean }): Promise<void | LeadMoveOutcome>;
  /** EPIC-P117 T117.14: `lead: "reclaim"` — die Quelle holt die Führung zurück. */
  handover(sessionId: string, input: HandoverReclaimInput, actor?: string): Promise<LeadReclaimOutcome>;
  async handover(sessionId: string, input: HandoverProgram, actor?: string, options: { allowSecrets?: boolean } = {}): Promise<SessionRecord | LeadMoveOutcome | LeadReclaimOutcome | void> {
    return this.parts.handoverUC.execute(sessionId, input, actor, options);
  }
  /** EPIC-P117 T117.9: Vorschau und Versand der Zweitmeinung (ADR-0155 §3) — ohne Häfen laut 501, nie stillos. */
  async secondOpinionPreview(sessionId: string, wunsch: SecondOpinionWunsch, actor: string): Promise<SecondOpinionVorschau> {
    return this.zweitmeinung().preview(sessionId, wunsch, actor);
  }
  secondOpinionSend(sessionId: string, wunsch: SecondOpinionWunsch, actor: string, consent: string): Promise<SecondOpinionVersand> {
    return this.zweitmeinung().send(sessionId, wunsch, actor, consent);
  }
  private zweitmeinung(): SessionSecondOpinion {
    if (!this.parts.secondOpinion) {
      throw new SecondOpinionRefused(501, { error: "second_opinion_not_wired", detail: "Zweitmeinung ist an diesem Hub nicht eingerichtet (SessionsOptions.secondOpinion fehlt)." });
    }
    return this.parts.secondOpinion.requests;
  }
  /** EPIC-P117 T117.10: startet das isolierte Ziel einer Zweitmeinung (ADR-0155 §3) — die Ziel-Session oder ein gemeldeter Fehler; ohne Häfen laut 501. */
  async startIsolatedTarget(source: SessionRecord, request: SecondOpinionRequest, prompt: string, actor?: string, optionen?: { nurOffen?: boolean }): Promise<IsolatedTargetStart> {
    if (!this.parts.secondOpinion) {
      throw new SecondOpinionRefused(501, { error: "second_opinion_not_wired", detail: "Zweitmeinung ist an diesem Hub nicht eingerichtet (SessionsOptions.secondOpinion fehlt)." });
    }
    return this.parts.secondOpinion.target.start(source, request, prompt, actor, optionen);
  }
  /** EPIC-P117 T117.11: die Aufträge der Quelle (Lesen, Policy `read`). */
  secondOpinionLinks(sessionId: string): Promise<SecondOpinionProjection> { return this.zweitmeinung().projection(sessionId); }
  /** EPIC-P117 T117.11: nur diesen Auftrag abbrechen (ADR-0155 §3 „Lebenszyklus") — die Quelle bleibt unberührt. */
  secondOpinionAbort(sessionId: string, requestId: string, actor: string): Promise<SecondOpinionVersand> { return this.zweitmeinung().abort(sessionId, requestId, actor); }
  /** EPIC-P117 T117.11: benachrichtigt über jedes neue Ereignis einer lebenden Session — öffnet nichts, startet nichts. */
  subscribeLive(sessionId: string, cb: (events: NormalizedEvent[]) => void): () => void {
    const live = this.parts.laufzeit.live.get(sessionId);
    if (!live) return () => undefined;
    live.subscribers.add(cb);
    return () => live.subscribers.delete(cb);
  }
  async backfillTurnMetrics(): Promise<number> { return this.parts.queries.backfillTurnMetrics(); }
  runEstimate(sessionId: string): RunEstimate | null { return this.parts.queries.runEstimate(sessionId); }
  turnMetrics(sessionId: string): TurnMetric[] { return this.parts.queries.turnMetrics(sessionId); }
  turnMetricsSummary(): TurnZusammenfassung[] { return this.parts.queries.turnMetricsSummary(); }
  evaluation(sessionId: string): Promise<EvalResult | null> { return this.parts.metricsUC.evaluation(sessionId); }
  async listEvaluations(): Promise<EvalResult[]> { return this.parts.metricsUC.listEvaluations(); }
  async recordEvaluation(sessionId: string, input: EvalRunInput): Promise<EvalResult> {
    return this.parts.metricsUC.recordEvaluation(sessionId, input);
  }
  makeContext(session: LiveSession): AdapterContext { return this.parts.turnUC.makeContext(session); }
  emitEvents(session: LiveSession, emitted: EmittedEvent[]): Promise<void> { return this.parts.emitUC.emitEvents(session, emitted); }
  emitMainSyncBaseEvent(session: LiveSession, base: WorktreeBasis): Promise<void> {
    return this.parts.emitUC.emitMainSyncBaseEvent(session, base);
  }
  emitSystem(session: LiveSession, kind: string, payload: Record<string, unknown>, summary?: string): Promise<void> {
    return this.parts.emitUC.emitSystem(session, kind, payload, summary);
  }
  activity(sessionId: string, activity: ActivityReport): Promise<Ack> {
    return this.parts.turnUC.activity(sessionId, activity);
  }
  registerActivity(sessionId: string, label: string, source = "external") {
    return this.parts.turnUC.registerActivity(sessionId, label, source);
  }
  endActivity(sessionId: string, id: string, code = 0): Promise<boolean> {
    return this.parts.turnUC.endActivity(sessionId, id, code);
  }
  setStatus(session: LiveSession, status: SessionStatus): Promise<void> { return this.parts.emitUC.setStatus(session, status); }
  persist(record: SessionRecord): void { this.parts.emitUC.persist(record); }
}
