import type { Ack, PromptAttachment, SteerInput } from "@ancientvoid/contracts";
import { isCompactionCommand, actorKind, promptWithAttachments } from "@ancientvoid/contracts";
import { type SteerMeta, type LiveSession } from "../domain/session-state.ts";
import { sessionTitle, originFromPrompt } from "../../../../../../packages/core/src/modules/sessions/session-state.ts";
import { STEER_TIMEOUT_DETAIL } from "./session-lifecycle-shared.ts";
import { SessionLifecycleOpen } from "./session-lifecycle-open.ts";

/** T106.61: steer / input slice. */
export abstract class SessionLifecycleSteer extends SessionLifecycleOpen {

  protected abstract stopImpl(sessionId: string, actor?: string): Promise<Ack>;
  protected abstract parkImpl(sessionId: string, actor?: string): Promise<Ack>;
  protected abstract reserviereInferenz(session: LiveSession): void;
  protected abstract inferenzVoll(session: LiveSession): boolean;
  protected steerImpl(sessionId: string, input: SteerInput, actor?: string, meta?: SteerMeta): Promise<Ack> {
    // EPIC-P97: before the queue, the journal and the adapter see it.
    const held = input.kind === "prompt" && !meta?.allowSecrets && !meta?.fromQueue ? this.secretHold(input.text) : null;
    if (held) return Promise.reject(held);
    const previous = this.steerQueue.get(sessionId) ?? Promise.resolve();
    const run = previous.then(() => this.steerNow(sessionId, input, actor, meta));
    const settled = run.then(
      () => undefined,
      () => undefined,
    );
    this.steerQueue.set(sessionId, settled);
    void settled.then(() => {
      if (this.steerQueue.get(sessionId) === settled) this.steerQueue.delete(sessionId);
    });
    return run;
  }

  protected async steerNow(sessionId: string, input: SteerInput, actor?: string, meta?: SteerMeta): Promise<Ack> {
    // A mirror is a read-only view (ADR-0011 Erweiterung): nothing may be
    // steered, stopped or parked into opencode's session — loudly refused.
    if (input.kind === "prompt" || input.kind === "resume") await this.interruption.settled(sessionId);
    const mirrorRecord = this.get(sessionId);
    if (mirrorRecord?.controlMode === "mirror") {
      return { ok: false, detail: "Spiegel-Session ist nur lesbar — zum Weiterarbeiten übernehmen" };
    }
    const session = this.openStopped(sessionId);
    if (!session) {
      const record = this.get(sessionId);
      if (record?.status === "stopped") return { ok: false, detail: `adapter "${record.adapter}" not registered` };
      return { ok: false, detail: "session not live" };
    }
    // EPIC-P29 (AC-P29-3): kein Prompt erreicht einen Agenten, dessen
    // Workspace nicht bereit ist — weder wartender noch fehlerhafter.
    const wsBlocked = this.workspaceBlocked(session);
    if (wsBlocked) return { ok: false, detail: wsBlocked };
    if (session.record.status === "interrupted") {
      if (actorKind(actor) !== "human" && actorKind(actor) !== "fleet") return { ok: false, detail: "Nur Menschen dürfen unterbrochene Sessions fortsetzen." };
      if (input.kind === "resume") return this.resumeNow(sessionId, actor);
    }
    if (!session.handle && input.kind !== "prompt" && input.kind !== "configure") return { ok: false, detail: "session not live" };
    if (meta?.inputId && this.hasSeenInput(sessionId, meta.inputId)) {
      return { ok: true, detail: "duplicate input ignored" };
    }
    // T17.4: the first attempt may still be running after its wait timed
    // out — its outcome is unknown, so the same input id must not be
    // submitted twice (AC-P17-3).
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
    const features = this.registry.get(session.record.adapter)?.capabilities.features;
    const refused = features ? this.collaborators.harness.refuseSteer(features, session.record.adapter, input) : null;
    if (refused) return { ok: false, detail: refused };
    if (input.kind === "stop") {
      if (session.record.status === "stopped") return { ok: true };
      return this.stopImpl(sessionId, actor);
    }
    if (input.kind === "park") {
      // EPIC-P15 T15.3: the phone's Pause. Reaches the adapter AND sets the status — a bare adapter
      // steer used to kill the process and leave the session "working".
      if (session.record.status === "parked") return { ok: true };
      const done = await this.parkImpl(sessionId, actor);
      if (done.ok) await this.commitSteer(session, meta, foreignWriter, actor);
      return done;
    }
    if (input.kind === "configure") {
      const done = await this.configure(session, input, actor);
      if (done.ok) await this.commitSteer(session, meta, foreignWriter, actor);
      return done;
    }
    // EPIC-P15 T15.3: "Vormerken" — the prompt waits for the running turn instead of starting a second process.
    const caps = this.registry.get(session.record.adapter)?.capabilities;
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
    // ADR-0085: "jetzt nicht vormerken" ist eine ausdrueckliche Wahl des Nutzers. Sie ist
    // nur dort erlaubt, wo der Adapter Eingaben mitten im laufenden Zug zusichert.
    const wantsNow = !compact && meta?.queue === false && caps?.midTurnInput === true;
    // BUG-0272 (ADR-0116): auch ein belegter Einzelslot-Endpoint vormerken — die
    // Meldung wartet im Hub, statt dass zwei Sitzungen sich im KV verdrängen.
    const endpointBelegt = input.kind === "prompt" && !wantsNow && !meta?.fromQueue && this.inferenzVoll(session);
    if (
      input.kind === "prompt" && !wantsNow && (meta?.queue || nextTurn || endpointBelegt) &&
      !meta?.fromQueue && session.handle &&
      (["starting", "working", "waiting_approval"].includes(session.record.status) || endpointBelegt)
    ) {
      const item = this.queue.add(sessionId, input.text, input.attachments, actor ?? null);
      await this.emitSystem(session, "session.queued", { queueId: item.id, position: this.queue.count(sessionId), actor: actor ?? null });
      if (endpointBelegt) {
        // Der Grund steht in der Akte: Wartende sehen "Modell besetzt", nicht "nichts passiert".
        await this.emitSystem(session, "inference.slot_wait", {
          endpoint: this.inferenzEndpoint(session),
          inhaber: session.record.id,
          grund: "modell_besetzt",
        });
      }
      await this.commitSteer(session, meta, foreignWriter, actor);
      if (this.canDrain(session)) this.scheduleDrain(sessionId);
      return { ok: true, detail: "queued" };
    }
    let delivered = input;
    // BUG-0100: Ein Zug, dessen letzter Worker beendet ist, während die
    // Abschluss-Klassifizierung (250 ms) noch läuft, würde einen Prompt an
    // das tote Handle verlieren (CI-Lauf 3038014959). Erst den abgeschnittenen
    // Zug sauber abschließen (turn_end), dann normal weitermachen.
    // workerExitPending unterscheidet den toten Zwischenzustand von
    // in-proc-Adaptern, die nie einen Worker-Prozess haben.
    if (input.kind === "prompt" && session.workerExitPending && (session.record.status === "working" || session.record.status === "starting")) {
      await this.interruption.interrupt(session, "worker_exit");
      session.workerExitPending = false;
    }
    const reopening = input.kind === "prompt" && (session.record.status === "stopped" || !session.handle);
    if (input.kind === "prompt" && session.skillName && !reopening) {
      delivered = { ...input, text: await this.promptWithSkill(session, input.text) };
    }
    const gated = await this.flow.gateSteer(session, input, delivered, actor);
    if (gated) return gated;
    if (input.kind === "prompt") await this.emitPrompt(session, input.text, actor, input.attachments);
    if (delivered.kind === "prompt") delivered = this.withAttachments(session, delivered);
    if (input.kind === "prompt" && delivered.kind === "prompt") delivered = { ...delivered, text: this.withAccessHint(session, input.text, delivered.text) };
    if (reopening && delivered.kind === "prompt") {
      // BUG-0016: the reopen is a steer like any other — without the
      // commit, a retried input id started the provider a second time.
      // T17.4: same hard wait as every submission (see submitAndWait).
      this.reserviereInferenz(session);
      const reopened = await this.submitAndWait(
        session,
        meta,
        foreignWriter,
        actor,
        "prompt",
        () => this.continueStopped(session, delivered, actor),
      );
      if (!reopened.ok) this.gebeInferenzFrei(session);
      if (reopened.ok) await this.commitSteer(session, meta, foreignWriter, actor);
      return reopened;
    }
    if (delivered.kind === "prompt") {
      const occupied = this.claimDirectCheckout(session);
      if (occupied) return { ok: false, detail: occupied };
      await this.ensureWorkdir(session);
    }
    if (delivered.kind === "prompt") this.reserviereInferenz(session);
    const ack = await this.submitAndWait(
      session,
      meta,
      foreignWriter,
      actor,
      input.kind,
      () => session.adapter.steer(session.handle!, delivered, this.makeContext(session)),
    );
    if (!ack.ok && delivered.kind === "prompt") this.gebeInferenzFrei(session);
    // EPIC-P15 T15.3: a prompt after a manual Pause starts the next turn — the status follows.
    // (Budget and daily-cap parks keep their own rules.)
    if (ack.ok && delivered.kind === "prompt" && session.record.status === "parked" && session.record.parkReason === "manual") {
      session.record.parkReason = null;
      await this.setStatus(session, "working");
    }
    // BUG-0349: „Weiter“ (resume) einer manuell geparkten Session folgt demselben Weg — ein Loop wird ohne
    // neuen Prompt fortgesetzt und blieb sonst „pausiert“, während er lief. Budget- und Tageslimit-Parks bleiben.
    if (ack.ok && input.kind === "resume" && session.record.status === "parked" && session.record.parkReason === "manual") {
      session.record.parkReason = null;
      await this.setStatus(session, "working");
    }
    // BUG found via T2.8's own audit test: emitSystem() builds
    // `{ kind, ...payload }`, where `kind` is this call's own event-kind
    // string ("session.steer") — a payload field ALSO named `kind` (the
    // steer input's kind, e.g. "resume") silently overwrote it, so every
    // non-"prompt" steer's audit event had payload.kind === "resume"/
    // "park" instead of "session.steer" ever since T2.4 introduced this
    // call. Named `steerKind` here to never collide again.
    await this.emitSystem(session, "session.steer", { steerKind: input.kind, ok: ack.ok, actor: actor ?? null, ...(ack.ok ? {} : { detail: ack.detail ?? null }) });
    if (ack.ok) await this.commitSteer(session, meta, foreignWriter, actor);
    return ack;
  }

  /**
   * ADR-0033: model and permission mode of a session. A live adapter applies it
   * at the latest on the next turn; a stopped session passes it on when it is
   * continued. The change is an event, so recovery finds it again (K7).
   */
  protected async configure(session: LiveSession, input: Extract<SteerInput, { kind: "configure" }>, actor?: string): Promise<Ack> {
    if (session.handle && session.record.status !== "stopped") {
      const ack = await session.adapter.steer(session.handle, input, this.makeContext(session));
      if (!ack.ok) return ack;
    }
    if (input.model !== undefined) session.record.model = input.model;
    if (input.permissionMode !== undefined) session.record.permissionMode = input.permissionMode;
    session.record.updatedAt = new Date().toISOString();
    this.persist(session.record);
    await this.emitSystem(session, "session.configured", {
      model: session.record.model,
      permissionMode: session.record.permissionMode,
      actor: actor ?? null,
    });
    return { ok: true };
  }

  /** The user's own input as a chat message — as typed, without the skill
   * chain the hub puts in front for the provider. The hub is the one source
   * for these; adapters no longer echo prompts as `user` events. */
  protected override async emitPrompt(session: LiveSession, text: string, actor?: string, attachments?: readonly PromptAttachment[]): Promise<void> {
    // A session that had no start prompt takes its first reply as title.
    if (!session.record.handoverFrom) {
      if (!session.record.title) session.record.title = sessionTitle(text);
      session.record.originIntent ??= await this.sessionOrigin(session.record) ?? originFromPrompt(text);
    }
    session.titlePrompt ??= text;
    // T7.10: references only (K5) — never the bytes or the extracted text.
    const refs = attachments?.map((a) => ({ id: a.id, name: a.name, mimeType: a.mimeType, kind: a.kind, bytes: a.bytes, method: a.method }));
    await this.emitEvents(session, [
      { type: "user", summary: text.slice(0, 200) || `${refs?.length ?? 0} Anhang/Anhänge`, payload: { kind: "session.prompt", text, actor: actor ?? null, ...(refs && refs.length > 0 ? { attachments: refs } : {}) } },
    ]);
  }

  /**
   * T7.10 (ADR-0022): a harness that takes files or images itself gets the
   * attachments; any other gets their text inside the prompt.
   */
  protected override withAttachments<T extends { text: string; attachments?: PromptAttachment[] | undefined }>(session: LiveSession, input: T): T {
    if (!input.attachments || input.attachments.length === 0) return input;
    const f = this.registry.get(session.record.adapter)?.capabilities.features;
    if (f?.images || f?.files) return input;
    const { attachments, ...rest } = input;
    return { ...rest, text: promptWithAttachments(input.text, attachments) } as T;
  }

  /** Records a delivered steer and, for a takeover, who handed over to whom. */
  protected async commitSteer(session: LiveSession, meta: SteerMeta | undefined, foreignWriter: string | null, actor?: string): Promise<void> {
    this.commitSteerMeta(session, meta);
    if (foreignWriter && meta?.clientId) {
      await this.emitSystem(session, "session.writer_takeover", { from: foreignWriter, to: meta.clientId, actor: actor ?? null });
    }
  }

  /**
   * EPIC-P17 T17.4: every prompt submission waits at most `steerWaitMs`.
   * A timeout answers "outcome unknown" (visible as session.steer_timeout)
   * and NEVER resubmits: the input id stays reserved for the still-running
   * attempt, and a late success still commits it — a retry with the same
   * id then dedups against the store like any delivered input.
   */
  protected override async submitAndWait(
    session: LiveSession,
    meta: SteerMeta | undefined,
    foreignWriter: string | null,
    actor: string | undefined,
    steerKind: SteerInput["kind"],
    submit: () => Promise<Ack>,
  ): Promise<Ack> {
    const sessionId = session.record.id;
    const inputId = meta?.inputId;
    if (inputId) {
      const ids = this.inFlightInputs.get(sessionId) ?? new Set<string>();
      ids.add(inputId);
      this.inFlightInputs.set(sessionId, ids);
    }
    let timer: ReturnType<typeof setTimeout> | undefined = undefined;
    const expired = new Promise<{ expired: true }>((resolve) => {
      timer = setTimeout(() => resolve({ expired: true }), this.steerWaitMs);
    });
    const attempt = submit();
    const outcome = await Promise.race([attempt.then((ack) => ({ ack })), expired]);
    clearTimeout(timer);
    if ("ack" in outcome) {
      this.releaseInFlight(sessionId, inputId);
      return outcome.ack;
    }
    // The wait is over, the attempt is not — its late result still counts.
    void attempt
      .then(async (ack) => {
        if (ack.ok) await this.commitSteer(session, meta, foreignWriter, actor).catch(() => undefined);
      })
      .catch(() => undefined)
      .finally(() => this.releaseInFlight(sessionId, inputId));
    await this.emitSystem(session, "session.steer_timeout", {
      steerKind,
      inputId: inputId ?? null,
      waitedMs: this.steerWaitMs,
      detail: STEER_TIMEOUT_DETAIL,
    });
    return { ok: false, detail: STEER_TIMEOUT_DETAIL };
  }

  /** T17.4: the attempt settled — free its input id for retries. */
  protected releaseInFlight(sessionId: string, inputId: string | undefined): void {
    if (!inputId) return;
    const ids = this.inFlightInputs.get(sessionId);
    if (!ids) return;
    ids.delete(inputId);
    if (ids.size === 0) this.inFlightInputs.delete(sessionId);
  }

  protected inputInFlight(sessionId: string, inputId: string): boolean {
    return this.inFlightInputs.get(sessionId)?.has(inputId) ?? false;
  }

}
