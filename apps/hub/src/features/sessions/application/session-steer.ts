/**
 * EPIC-P112 T112.51 — Gruppe S (Steuerung), ohne extends.
 */
import type { Ack, ActivityReport, AdapterContext, PromptAttachment, SessionRecord, SessionStatus, SteerInput } from "@ancientvoid/contracts";
import { isCompactionCommand, actorKind } from "@ancientvoid/contracts";
import {
  WRITER_LEASE_MS,
  TURN_END_SETTLE_MS,
  type SteerMeta,
  type LiveSession,
} from "../domain/session-state.ts";
import type { SessionQueue } from "../domain/session-queue.ts";
import { beginActivity, closeActivity } from "../domain/activity-register.ts";
import type { AdapterPort, GeheimnisGehalten, SessionCollaborators, SessionInputs } from "./ports.ts";
import type { ApprovalFlow } from "./approval-flow.ts";
import type { SessionInterruption } from "./session-interruption.ts";
import type { SessionActivities } from "./session-activity.ts";
import { ARCHIVED_DETAIL, RECOVERING_DETAIL, STEER_TIMEOUT_DETAIL } from "./session-lifecycle-shared.ts";
import type { SessionRules } from "./session-rules.ts";
import { launchContext, unlessLocked, type LeadGuard, type LeadGuardContext } from "./lead-guard.ts";
import { isTurnChoice, steerEntryRefusal } from "../domain/turn-choice.ts";
import { TECHNICAL_TARGET_DETAILS } from "../domain/technical-target.ts";
import type { TurnChoice } from "./turn-choice.ts";
import { fitConfigureEffort } from "./effort-catalog.ts";
import { ENGINE_STARTS_DETAIL } from "./engine-hold.ts";

export interface SessionSteerDeps {
  live: Map<string, LiveSession>;
  registry: AdapterPort;
  queue: SessionQueue;
  flow: ApprovalFlow;
  interruption: SessionInterruption;
  activityTracker: SessionActivities;
  collaborators: SessionCollaborators;
  turnChoice: TurnChoice;
  inputs: SessionInputs;
  steerQueue: Map<string, Promise<void>>;
  inFlightInputs: Map<string, Set<string>>;
  steerWaitMs: number;
  shuttingDown: () => boolean;
  secretHold: (prompt: string | null | undefined) => GeheimnisGehalten | null;
  get: (sessionId: string) => SessionRecord | undefined;
  openStopped: (sessionId: string) => LiveSession | undefined;
  /** ADR-0155 §3 (T117.10): die Einmal-Session — an jedem Zustellort vor jedem Prompt und Resume. */
  once: (session: LiveSession) => Promise<boolean>;
  workspaceBlocked: (session: LiveSession) => string | null;
  resumeNow: (sessionId: string, actor?: string) => Promise<Ack>;
  stopImpl: (sessionId: string, actor?: string) => Promise<Ack>;
  parkImpl: (sessionId: string, actor?: string) => Promise<Ack>;
  inferenzVoll: (session: LiveSession) => boolean;
  inferenzEndpoint: (session: LiveSession) => string | null;
  engineStarts: (session: LiveSession) => Promise<boolean>; // ADR-0199
  canDrain: (session: LiveSession) => boolean;
  scheduleDrain: (sessionId: string) => void;
  reserviereInferenz: (session: LiveSession) => void;
  gebeInferenzFrei: (session: LiveSession) => void;
  promptWithSkill: (session: LiveSession, text: string) => Promise<string>;
  emitPrompt: (session: LiveSession, text: string, actor?: string, attachments?: readonly PromptAttachment[]) => Promise<void>;
  emitSystem: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
  withAttachments: <T extends { text: string; attachments?: PromptAttachment[] | undefined }>(session: LiveSession, input: T) => T;
  withAccessHint: (session: LiveSession, original: string, prompt: string) => string;
  rules: SessionRules;
  claimDirectCheckout: (session: LiveSession) => string | null;
  ensureWorkdir: (session: LiveSession) => Promise<void>;
  /** Das optionale Modell ist die Einmalwahl des neu geöffneten Zuges (ADR-0155 §2). */
  continueStopped: (session: LiveSession, input: Extract<SteerInput, { kind: "prompt" }>, actor?: string, turnModel?: string, launch?: LeadGuardContext) => Promise<Ack>;
  makeContext: (session: LiveSession) => AdapterContext;
  setStatus: (session: LiveSession, status: SessionStatus) => Promise<void>;
  persist: (record: SessionRecord) => void; loggerError: (msg: string, fields: Record<string, unknown>) => void;
  createId: () => string; lead: LeadGuard; // EPIC-P117 T117.14: der Führungswächter (ADR-0155 §4)
}

const knownInput = (): Ack => ({ ok: true, detail: "duplicate input ignored" });

export class SessionSteer {
  private readonly deps: SessionSteerDeps;
  constructor(deps: SessionSteerDeps) {
    this.deps = deps;
  }

  activity(sessionId: string, activity: ActivityReport): Promise<Ack> {
    return this.deps.activityTracker.report(sessionId, activity);
  }

  async registerActivity(sessionId: string, label: string, source = "external"): Promise<{ id: string } | null> {
    const session = this.deps.live.get(sessionId);
    if (!session) return null;
    const id = `job:${this.deps.createId()}`;
    const entry = { id, source, label: label.trim() || "Hintergrundarbeit", startedAt: new Date().toISOString() };
    beginActivity(session, entry);
    if (session.record.status === "idle" || session.record.status === "error") await this.deps.setStatus(session, "working");
    await this.deps.emitSystem(session, "session.activity_begin", { ...entry });
    return { id };
  }

  async endActivity(sessionId: string, id: string, code = 0): Promise<boolean> {
    const session = this.deps.live.get(sessionId);
    const closed = session && closeActivity(session, id, code, new Date().toISOString());
    if (!session || !closed) return false;
    await this.deps.emitSystem(session, "session.activity_end", { id, code, endedAt: closed.endedAt });
    if (session.mainTurnIdle === false && closed.entry.source === "provider") return true;
    if (session.activities.size === 0 && (session.activeWorkers ?? 0) === 0 && session.record.status === "working") {
      if (code !== 0) {
        await this.deps.emitSystem(session, "session.turn_end", { code, reason: "error", detail: closed.entry.label });
        await this.deps.setStatus(session, "error");
      } else {
        await this.deps.setStatus(session, "idle");
        await this.deps.emitSystem(session, "session.turn_end", { code });
      }
    }
    return true;
  }

  scheduleInterruption(session: LiveSession, signal: AbortSignal, current: () => boolean = () => true): void {
    setTimeout(() => {
      if (!current() || signal.aborted || this.deps.shuttingDown() || (session.activeWorkers ?? 0) > 0) return;
      void this.deps.interruption.interrupt(session, "worker_exit").catch((err) =>
        this.deps.loggerError("interruption not recorded", { sessionId: session.record.id, err: String(err) }),
      );
    }, TURN_END_SETTLE_MS).unref();
  }

  hasSeenInput(sessionId: string, inputId: string): boolean {
    return this.deps.inputs.seen(sessionId, inputId);
  }

  commitSteerMeta(session: LiveSession, meta: SteerMeta | undefined): void {
    session.record.inputRevision += 1;
    if (meta?.clientId) {
      session.record.writerClient = meta.clientId;
      session.record.writerLeaseUntil = new Date(Date.now() + WRITER_LEASE_MS).toISOString();
    }
    this.deps.persist(session.record);
    if (!meta?.inputId) return;
    this.deps.inputs.commit(session.record.id, meta.inputId);
  }

  steer(sessionId: string, input: SteerInput, actor?: string, meta?: SteerMeta): Promise<Ack> {
    const held = input.kind === "prompt" && !meta?.allowSecrets && !meta?.fromQueue ? this.deps.secretHold(input.text) : null;
    if (held) return Promise.reject(held);
    const atEntry = steerEntryRefusal(input, actor);
    if (atEntry) return Promise.resolve({ ok: false, detail: atEntry });
    const previous = this.deps.steerQueue.get(sessionId) ?? Promise.resolve();
    const run = previous.then(() => this.steerNow(sessionId, input, actor, meta));
    const settled = run.then(() => undefined, () => undefined);
    this.deps.steerQueue.set(sessionId, settled);
    void settled.then(() => {
      if (this.deps.steerQueue.get(sessionId) === settled) this.deps.steerQueue.delete(sessionId);
    });
    return run;
  }

  async steerNow(sessionId: string, input: SteerInput, actor?: string, meta?: SteerMeta): Promise<Ack> {
    if (input.kind === "prompt" || input.kind === "resume") await this.deps.interruption.settled(sessionId);
    const mirrorRecord = this.deps.get(sessionId);
    if (mirrorRecord?.controlMode === "mirror") {
      return { ok: false, detail: "Spiegel-Session ist nur lesbar — zum Weiterarbeiten übernehmen" };
    }
    const session = this.deps.openStopped(sessionId);
    if (!session) {
      const record = this.deps.get(sessionId);
      if (record?.status === "stopped") return { ok: false, detail: `adapter "${record.adapter}" not registered` };
      return { ok: false, detail: "session not live" };
    }
    // ADR-0155 §3: ein technisches Ziel ist eine Einmal-Session — abgelehnt, bevor etwas journalisiert, vorgemerkt oder zugestellt wird.
    const neu = input.kind === "prompt" || input.kind === "resume"; // beides startet die Arbeit neu
    if (neu && (await this.deps.once(session))) return { ok: false, detail: TECHNICAL_TARGET_DETAILS.einmalSession };
    // EPIC-P117 T117.14 (ADR-0155 §4 „Wächter“): wer nicht führt, nimmt weder Prompt noch Resume an — vor der Warteschlange und jedem Nebeneffekt.
    const leadLocked = neu ? await this.deps.lead.guard(session, launchContext(meta)) : null;
    if (leadLocked) return { ok: false, detail: leadLocked };
    const wsBlocked = this.deps.workspaceBlocked(session);
    // BUG-0391: ein Prompt oder Resume startet die Arbeit neu — eine archivierte Session bleibt unsichtbar.
    if (neu && session.record.archived) return { ok: false, detail: ARCHIVED_DETAIL };
    if (neu && session.recovering) return { ok: false, detail: RECOVERING_DETAIL };
    if (wsBlocked) return { ok: false, detail: wsBlocked };
    if (session.record.status === "interrupted") {
      if (actorKind(actor) !== "human" && actorKind(actor) !== "fleet") return { ok: false, detail: "Nur Menschen dürfen unterbrochene Sessions fortsetzen." };
      if (input.kind === "resume") return this.deps.resumeNow(sessionId, actor);
    }
    if (!session.handle && input.kind !== "prompt" && input.kind !== "configure") return { ok: false, detail: "session not live" };
    if (meta?.inputId) {
      const known = isTurnChoice(input) ? this.deps.turnChoice.known(sessionId, input, meta.inputId) : this.hasSeenInput(sessionId, meta.inputId) ? knownInput() : null;
      if (known) return known;
    }
    if (meta?.inputId && this.inputInFlight(sessionId, meta.inputId)) {
      return { ok: false, detail: "input in flight — outcome of the earlier attempt is unknown" };
    }
    if (meta?.revision !== undefined && meta.revision !== session.record.inputRevision) {
      return { ok: false, detail: "revision conflict" };
    }
    const leaseUntil = session.record.writerLeaseUntil ? Date.parse(session.record.writerLeaseUntil) : 0;
    const foreignWriter =
      meta?.clientId && session.record.writerClient && session.record.writerClient !== meta.clientId && leaseUntil > Date.now()
        ? session.record.writerClient
        : null;
    if (foreignWriter && !meta?.takeover) return { ok: false, detail: "writer lease held" };
    const features = this.deps.registry.get(session.record.adapter)?.capabilities.features;
    const refused = features ? this.deps.collaborators.harness.refuseSteer(features, session.record.adapter, input) : null;
    if (refused) return { ok: false, detail: refused };
    if (input.kind === "stop") {
      if (session.record.status === "stopped") return { ok: true };
      return this.deps.stopImpl(sessionId, actor);
    }
    if (input.kind === "park") {
      if (session.record.status === "parked") return { ok: true };
      const done = await this.deps.parkImpl(sessionId, actor);
      if (done.ok) await this.commitSteer(session, meta, foreignWriter, actor);
      return done;
    }
    if (input.kind === "configure") {
      const fitted = await fitConfigureEffort(this.deps.registry.get(session.record.adapter)?.adapter, session.record, input);
      if (typeof fitted === "string") return { ok: false, detail: fitted };
      const done = await this.configure(session, fitted, actor);
      if (done.ok) await this.commitSteer(session, meta, foreignWriter, actor);
      return done;
    }
    const caps = this.deps.registry.get(session.record.adapter)?.capabilities;
    const compact = input.kind === "prompt" && isCompactionCommand(input.text);
    if (compact) {
      const command = caps?.commands?.find((entry) => entry.name === "/compact");
      if (!command || command.scope === "start") return { ok: false, detail: `${session.record.adapter}: /compact wird nicht unterstützt` };
      if (input.attachments?.length) return { ok: false, detail: "/compact nimmt keine Anhänge an" };
      if (command.scope === "steer" && (!session.handle || ["stopped", "parked"].includes(session.record.status))) {
        return { ok: false, detail: "/compact erfordert eine laufende Session" };
      }
    }
    const nextTurn = compact || caps?.promptDelivery === "next-turn";
    const wantsNow = !compact && meta?.queue === false && caps?.midTurnInput === true;
    const endpointBelegt = input.kind === "prompt" && !wantsNow && !meta?.fromQueue && this.deps.inferenzVoll(session);
    // ADR-0155 §2: die Einmalwahl wird geprüft, bevor der Prompt-Pfad etwas einreiht oder zustellt.
    const choice = isTurnChoice(input) ? input : null;
    const engineStarts = input.kind === "prompt" && !meta?.fromQueue && (await this.deps.engineStarts(session));
    const notAllowed = !choice ? null : engineStarts ? ENGINE_STARTS_DETAIL : await this.deps.turnChoice.refusal(session, choice, wantsNow);
    if (notAllowed) return { ok: false, detail: notAllowed };
    if (
      input.kind === "prompt" && !meta?.fromQueue && (engineStarts || (!wantsNow && (meta?.queue || nextTurn || endpointBelegt) && session.handle &&
      (["starting", "working", "waiting_approval"].includes(session.record.status) || endpointBelegt)))
    ) {
      if (engineStarts && !["starting", "working", "waiting_approval"].includes(session.record.status)) session.heldForEngine = true;
      const item = this.deps.queue.add(sessionId, input.text, input.attachments, actor ?? null);
      await this.deps.emitSystem(session, "session.queued", { queueId: item.id, position: this.deps.queue.count(sessionId), actor: actor ?? null });
      if (endpointBelegt || engineStarts) {
        await this.deps.emitSystem(session, "inference.slot_wait", {
          endpoint: this.deps.inferenzEndpoint(session),
          inhaber: session.record.id,
          grund: engineStarts ? "modell_startet" : "modell_besetzt",
        });
      }
      await this.commitSteer(session, meta, foreignWriter, actor);
      if (this.deps.canDrain(session)) this.deps.scheduleDrain(sessionId);
      return { ok: true, detail: "queued" };
    }
    if (input.kind === "prompt") session.heldForEngine = false; // ab hier läuft die Session: der Rest der Schlange wartet auf ihr Zugende
    let delivered = input;
    if (input.kind === "prompt" && session.workerExitPending && (session.record.status === "working" || session.record.status === "starting")) {
      await this.deps.interruption.interrupt(session, "worker_exit");
      session.workerExitPending = false;
    }
    // Eine Einmalwahl öffnet immer neu (Stopp, dann Einmal-Prozess) — nie ein Prompt an den lebenden Prozess.
    const reopening = input.kind === "prompt" && (choice !== null || session.record.status === "stopped" || !session.handle);
    if (input.kind === "prompt" && session.skillName && !reopening) {
      delivered = { ...input, text: await this.deps.promptWithSkill(session, input.text) };
    }
    // Eine Freigabe läuft genau einmal (ADR-0019): der freigegebene Weg kommt ohne erneutes Gate hierher.
    const gated = meta?.approvalId ? null : await this.deps.flow.gateSteer(session, input, delivered, actor);
    if (gated) return gated;
    if (input.kind === "prompt") await this.deps.emitPrompt(session, input.text, actor, input.attachments);
    if (delivered.kind === "prompt") delivered = this.deps.withAttachments(session, delivered);
    if (input.kind === "prompt" && delivered.kind === "prompt") delivered = { ...delivered, text: this.deps.withAccessHint(session, input.text, delivered.text) };
    if (reopening && delivered.kind === "prompt") {
      const begun = choice ? await this.deps.turnChoice.begin(session, choice, actor, meta?.inputId) : null;
      if (begun) return begun;
      this.deps.reserviereInferenz(session);
      const reopened = await this.submitAndWait(
        session,
        meta,
        foreignWriter,
        actor,
        "prompt",
        () => this.deps.continueStopped(session, delivered, actor, choice?.model, launchContext(meta)),
        choice ? (ack) => this.deps.turnChoice.finish(session, choice, actor, meta ?? {}, ack) : undefined,
      );
      if (!reopened.ok) this.deps.gebeInferenzFrei(session);
      if (reopened.ok) await this.commitSteer(session, meta, foreignWriter, actor);
      return reopened;
    }
    if (delivered.kind === "prompt") {
      const occupied = this.deps.claimDirectCheckout(session);
      if (occupied) return { ok: false, detail: occupied };
      await this.deps.ensureWorkdir(session);
    }
    if (delivered.kind === "prompt") this.deps.reserviereInferenz(session);
    const ack = await this.submitAndWait(
      session,
      meta,
      foreignWriter,
      actor,
      input.kind,
      () => delivered.kind === "prompt"
        ? this.deps.rules.deliver(session, delivered.text, (text) => unlessLocked(this.deps.lead.refusal(session, launchContext(meta)), () => session.adapter.steer(session.handle!, { ...delivered, text }, this.deps.makeContext(session))), { accepted: (a) => a.ok })
        : session.adapter.steer(session.handle!, delivered, this.deps.makeContext(session)),
    );
    if (!ack.ok && delivered.kind === "prompt") this.deps.gebeInferenzFrei(session);
    if (ack.ok && delivered.kind === "prompt" && session.record.status === "parked" && session.record.parkReason === "manual") {
      session.record.parkReason = null;
      await this.deps.setStatus(session, "working");
    }
    if (ack.ok && input.kind === "resume" && session.record.status === "parked" && session.record.parkReason === "manual") {
      session.record.parkReason = null;
      await this.deps.setStatus(session, "working");
    }
    await this.deps.emitSystem(session, "session.steer", { steerKind: input.kind, ok: ack.ok, actor: actor ?? null, ...(ack.ok ? {} : { detail: ack.detail ?? null }) });
    if (ack.ok) await this.commitSteer(session, meta, foreignWriter, actor);
    return ack;
  }

  async configure(session: LiveSession, input: Extract<SteerInput, { kind: "configure" }>, actor?: string): Promise<Ack> {
    if (session.handle && session.record.status !== "stopped") {
      const ack = await session.adapter.steer(session.handle, input, this.deps.makeContext(session));
      if (!ack.ok) return ack;
    }
    if (input.model !== undefined) session.record.model = input.model;
    if (input.permissionMode !== undefined) session.record.permissionMode = input.permissionMode;
    if (input.effort !== undefined) session.record.effort = input.effort;
    session.record.updatedAt = new Date().toISOString();
    this.deps.persist(session.record);
    await this.deps.emitSystem(session, "session.configured", {
      model: session.record.model,
      permissionMode: session.record.permissionMode,
      effort: session.record.effort,
      actor: actor ?? null,
    });
    return { ok: true };
  }

  async commitSteer(session: LiveSession, meta: SteerMeta | undefined, foreignWriter: string | null, actor?: string): Promise<void> {
    this.commitSteerMeta(session, meta);
    if (foreignWriter && meta?.clientId) {
      await this.deps.emitSystem(session, "session.writer_takeover", { from: foreignWriter, to: meta.clientId, actor: actor ?? null });
    }
  }

  async submitAndWait(
    session: LiveSession,
    meta: SteerMeta | undefined,
    foreignWriter: string | null,
    actor: string | undefined,
    steerKind: SteerInput["kind"],
    submit: () => Promise<Ack>,
    /** ADR-0155 §2: ruft bei jedem Ack eines Einmal-Zugs auf — sofort oder verspätet. */
    onAck?: (ack: Ack) => Promise<void>,
  ): Promise<Ack> {
    const sessionId = session.record.id;
    const inputId = meta?.inputId;
    if (inputId) {
      const ids = this.deps.inFlightInputs.get(sessionId) ?? new Set<string>();
      ids.add(inputId);
      this.deps.inFlightInputs.set(sessionId, ids);
    }
    let timer: ReturnType<typeof setTimeout> | undefined = undefined;
    const expired = new Promise<{ expired: true }>((resolve) => {
      timer = setTimeout(() => resolve({ expired: true }), this.deps.steerWaitMs);
    });
    const attempt = submit();
    const outcome = await Promise.race([attempt.then((ack) => ({ ack })), expired]);
    clearTimeout(timer);
    if ("ack" in outcome) {
      this.releaseInFlight(sessionId, inputId);
      await onAck?.(outcome.ack);
      return outcome.ack;
    }
    void attempt
      .then(async (ack) => {
        await onAck?.(ack);
        if (ack.ok) await this.commitSteer(session, meta, foreignWriter, actor).catch(() => undefined);
      })
      .catch(() => undefined)
      .finally(() => this.releaseInFlight(sessionId, inputId));
    await this.deps.emitSystem(session, "session.steer_timeout", {
      steerKind,
      inputId: inputId ?? null,
      waitedMs: this.deps.steerWaitMs,
      detail: STEER_TIMEOUT_DETAIL,
    });
    return { ok: false, detail: STEER_TIMEOUT_DETAIL };
  }

  releaseInFlight(sessionId: string, inputId: string | undefined): void {
    if (!inputId) return;
    const ids = this.deps.inFlightInputs.get(sessionId);
    if (!ids) return;
    ids.delete(inputId);
    if (ids.size === 0) this.deps.inFlightInputs.delete(sessionId);
  }

  inputInFlight(sessionId: string, inputId: string): boolean {
    return this.deps.inFlightInputs.get(sessionId)?.has(inputId) ?? false;
  }
}
