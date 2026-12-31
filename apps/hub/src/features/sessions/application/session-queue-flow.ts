/**
 * EPIC-P112 T112.51 — Gruppe S (Warteschlange / Drain / Inferenz-Slot), ohne extends.
 */
import type { Ack, HubLogger, SessionStatus, SteerInput } from "@ancientvoid/contracts";
import { isCompactionCommand } from "@ancientvoid/contracts";
import type { QueuedPrompt, SessionQueue } from "../domain/session-queue.ts";
import type { SteerMeta, LiveSession } from "../domain/session-state.ts";
import type { AdapterPort, GeheimnisGehalten, InferenzPforte } from "./ports.ts";
import { ENGINE_STARTS_DETAIL, type EngineHold } from "./engine-hold.ts";
import { STEER_TIMEOUT_DETAIL } from "./session-lifecycle-shared.ts";

export interface SessionQueueFlowDeps {
  live: Map<string, LiveSession>;
  registry: AdapterPort;
  queue: SessionQueue;
  uncertainQueue: Set<string>;
  draining: Set<string>;
  steerQueue: Map<string, Promise<void>>;
  pforte: InferenzPforte | undefined;
  engineHold: EngineHold | undefined;
  logger: HubLogger;
  secretHold: (prompt: string | null | undefined) => GeheimnisGehalten | null;
  hasSeenInput: (sessionId: string, inputId: string) => boolean;
  steerNow: (sessionId: string, input: SteerInput, actor?: string, meta?: SteerMeta) => Promise<Ack>;
  emitSystem: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
  setStatus: (session: LiveSession, status: SessionStatus) => Promise<void>;
}

export class SessionQueueFlow {
  private readonly deps: SessionQueueFlowDeps;
  constructor(deps: SessionQueueFlowDeps) {
    this.deps = deps;
  }

  queued(sessionId: string): QueuedPrompt[] {
    return this.deps.queue.list(sessionId).map((item) =>
      this.deps.uncertainQueue.has(item.id) ? { ...item, delivery: "unknown" as const } : item,
    );
  }

  sendQueuedNow(sessionId: string, queueId: string, actor?: string): Promise<Ack> {
    return this.chainWork(sessionId, async () => {
      const item = this.deps.queue.list(sessionId).find((q) => q.id === queueId);
      if (!item) return { ok: false, detail: "nicht mehr in der Warteschlange" };
      const session = this.deps.live.get(sessionId);
      if (!session) return { ok: false, detail: "Session nicht aktiv" };
      if (this.deps.uncertainQueue.has(queueId)) return { ok: false, detail: "Annahme unklar — zuerst den Verlauf prüfen." };
      if (await this.engineStarts(session)) return { ok: false, detail: ENGINE_STARTS_DETAIL };
      const caps = this.deps.registry.get(session.record.adapter)?.capabilities;
      if (caps?.promptDelivery === "next-turn" && caps?.midTurnInput !== true && session.record.status !== "idle") {
        return {
          ok: false,
          detail:
            "Dieser Adapter kann während des laufenden Zugs keine weitere Nachricht annehmen (Pi lenkt erst im nächsten Zug — ein zweiter Lauf auf derselben Sitzung überschreibt die Dateien). Die Nachricht bleibt vorgemerkt und geht automatisch raus, wenn der Zug fertig ist.",
        };
      }
      return this.deliverQueued(session, item, actor);
    });
  }

  async deliverQueued(session: LiveSession, item: QueuedPrompt, actor?: string): Promise<Ack> {
    this.deps.uncertainQueue.add(item.id);
    await this.deps.emitSystem(session, "session.queue_submitting", { queueId: item.id });
    let ack: Ack;
    try {
      ack = await this.deps.steerNow(
        session.record.id,
        { kind: "prompt", text: item.text, ...(item.attachments ? { attachments: item.attachments } : {}) },
        actor ?? item.actor ?? undefined,
        { fromQueue: true, inputId: item.id },
      );
    } catch (err) {
      ack = { ok: false, detail: STEER_TIMEOUT_DETAIL };
      await this.deps.emitSystem(session, "session.queue_uncertain", { queueId: item.id, detail: String(err).slice(0, 500) });
    }
    if (ack.detail === STEER_TIMEOUT_DETAIL) {
      if (["working", "idle"].includes(session.record.status)) await this.deps.setStatus(session, "error");
      await this.deps.emitSystem(session, "session.recovery_blocked", {
        queueId: item.id,
        detail: "Nachrichtenannahme unklar — Verlauf prüfen, abbrechen oder übergeben. Kein automatisches erneutes Senden.",
      });
    }
    if (ack.ok) {
      this.deps.queue.remove(session.record.id, item.id);
      if (isCompactionCommand(item.text) && this.canDrain(session)) this.scheduleDrain(session.record.id);
    }
    if (ack.detail !== STEER_TIMEOUT_DETAIL) {
      await this.deps.emitSystem(session, "session.queue_ack", { queueId: item.id, ok: ack.ok });
      this.deps.uncertainQueue.delete(item.id);
    }
    await this.deps.emitSystem(session, "session.dequeued", { queueId: item.id, ok: ack.ok, ...(ack.ok ? {} : { detail: ack.detail ?? null }) });
    return ack;
  }

  async unqueue(sessionId: string, queueId: string, actor?: string): Promise<boolean> {
    const removed = this.deps.queue.remove(sessionId, queueId);
    if (removed) this.deps.uncertainQueue.delete(queueId);
    const session = this.deps.live.get(sessionId);
    if (removed && session) await this.deps.emitSystem(session, "session.unqueued", { queueId, actor: actor ?? null });
    return removed;
  }

  editQueued(
    sessionId: string,
    queueId: string,
    patch: { text?: string | undefined; move?: "front" | "back" | undefined },
    actor?: string,
    options: { allowSecrets?: boolean } = {},
  ): Promise<Ack> {
    const held = options.allowSecrets ? null : this.deps.secretHold(patch.text);
    if (held) throw held;
    return this.chainWork(sessionId, async () => {
      const entry = this.deps.queue.list(sessionId).find((q) => q.id === queueId);
      if (!entry) return { ok: false, detail: "nicht mehr in der Warteschlange" };
      if (this.deps.uncertainQueue.has(queueId)) {
        return { ok: false, detail: "Annahme dieses Prompts ist unklar — Verlauf prüfen, nicht nachträglich ändern." };
      }
      const text = patch.text === undefined ? undefined : patch.text.trim();
      if (text !== undefined && text === "") return { ok: false, detail: "leerer Text wird nicht vorgemerkt" };
      if (text === undefined && !patch.move) return { ok: false, detail: "nichts zu ändern" };
      if (text !== undefined && text !== entry.text) {
        if (!this.deps.queue.updateText(sessionId, queueId, text)) return { ok: false, detail: "nicht mehr in der Warteschlange" };
      }
      if (patch.move) this.deps.queue.moveTo(sessionId, queueId, patch.move);
      const position = this.deps.queue.list(sessionId).findIndex((q) => q.id === queueId);
      const session = this.deps.live.get(sessionId);
      if (session) {
        if (text !== undefined && text !== entry.text) await this.deps.emitSystem(session, "session.queue_edited", { queueId, actor: actor ?? null });
        if (patch.move) await this.deps.emitSystem(session, "session.queue_moved", { queueId, position: position + 1, actor: actor ?? null });
      }
      return { ok: true, ...(position >= 0 ? { detail: `position ${position + 1}` } : {}) };
    });
  }

  scheduleDrain(sessionId: string): void {
    if (this.deps.draining.has(sessionId) || this.deps.queue.count(sessionId) === 0) return;
    this.deps.draining.add(sessionId);
    setTimeout(() => {
      this.deps.draining.delete(sessionId);
      void this.drainNext(sessionId)
        .catch((err) => this.deps.logger.warn("queue drain failed", { sessionId, err: err instanceof Error ? err.message : String(err) }));
    }, 0);
  }

  chainWork<T>(sessionId: string, work: () => Promise<T>): Promise<T> {
    const previous = this.deps.steerQueue.get(sessionId) ?? Promise.resolve();
    const run = previous.then(
      () => work(),
      () => work(),
    );
    const settled = run.then(
      () => undefined,
      () => undefined,
    );
    this.deps.steerQueue.set(sessionId, settled);
    void settled.then(() => {
      if (this.deps.steerQueue.get(sessionId) === settled) this.deps.steerQueue.delete(sessionId);
    });
    return run;
  }

  drainNext(sessionId: string): Promise<void> {
    return this.chainWork(sessionId, () => this.drainSlot(sessionId));
  }

  inferenzEndpoint(session: LiveSession): string | null {
    const ausKonfig = this.deps.registry.get(session.record.adapter)?.config?.["model"];
    const modell = session.record.model ?? (typeof ausKonfig === "string" ? ausKonfig : null);
    return modell ?? null;
  }

  inferenzVoll(session: LiveSession): boolean {
    const endpoint = this.inferenzEndpoint(session);
    if (!endpoint || !this.deps.pforte) return false;
    return !this.deps.pforte.frei(endpoint, session.record.id);
  }

  reserviereInferenz(session: LiveSession): void {
    const endpoint = this.inferenzEndpoint(session);
    if (!endpoint || !this.deps.pforte) return;
    this.deps.pforte.reservieren({
      endpoint,
      inhaber: session.record.id,
      priorität: "interaktiv",
      warum: "Zug",
      promptToken: null,
      maxToken: null,
    });
  }

  gebeInferenzFrei(session: LiveSession): void {
    const endpoint = this.inferenzEndpoint(session);
    if (!endpoint || !this.deps.pforte) return;
    this.deps.pforte.freigeben(endpoint, session.record.id);
  }

  canDrain(session: LiveSession): boolean {
    if (this.inferenzVoll(session)) return false;
    return session.record.status === "idle" || session.heldForEngine === true ||
      (session.record.status === "working" && session.mainTurnIdle === true && !session.turnFailed &&
        this.deps.registry.get(session.record.adapter)?.capabilities.midTurnInput === true);
  }

  /** ADR-0199: Ein Prompt an ein startendes Modell scheitert — er wartet in der Schlange. */
  async engineStarts(session: LiveSession): Promise<boolean> {
    return (await this.deps.engineHold?.starting(session.record.adapter)) ?? false;
  }

  async drainSlot(sessionId: string): Promise<void> {
    const session = this.deps.live.get(sessionId);
    if (!session || !this.canDrain(session)) return;
    await new Promise<void>((resolve) => setImmediate(resolve));
    await session.lifecycle;
    if (!this.canDrain(session)) return;
    const item = this.deps.queue.list(sessionId)[0];
    if (!item) return;
    if (await this.engineStarts(session)) {
      void this.deps.engineHold?.settled().then(() => this.scheduleDrain(sessionId));
      return;
    }
    if (this.deps.uncertainQueue.has(item.id)) {
      if (this.deps.hasSeenInput(sessionId, item.id)) {
        this.deps.queue.remove(sessionId, item.id);
        this.deps.uncertainQueue.delete(item.id);
        this.scheduleDrain(sessionId);
      } else {
        await this.deps.setStatus(session, "error");
        await this.deps.emitSystem(session, "session.recovery_blocked", {
          detail: "Annahme einer vorgemerkten Nachricht ist unklar. Verlauf prüfen; nicht automatisch erneut senden.",
          queueId: item.id,
        });
      }
      return;
    }
    await this.deliverQueued(session, item);
  }
}
