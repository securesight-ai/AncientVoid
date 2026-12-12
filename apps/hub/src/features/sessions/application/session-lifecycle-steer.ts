import type { Ack, PromptAttachment, SteerInput } from "@ancientvoid/contracts";
import { promptWithAttachments } from "@ancientvoid/contracts";
import { type SteerMeta, type LiveSession } from "../domain/session-state.ts";
import { sessionTitle, originFromPrompt } from "../domain/session-state.ts";
import { SessionLifecycleOpen } from "./session-lifecycle-open.ts";

/** T106.61 / T112.51: steer — Delegation an SessionSteer (Gruppe S). */
export abstract class SessionLifecycleSteer extends SessionLifecycleOpen {

  protected abstract stopImpl(sessionId: string, actor?: string): Promise<Ack>;
  protected abstract parkImpl(sessionId: string, actor?: string): Promise<Ack>;
  protected abstract reserviereInferenz(session: LiveSession): void;
  protected abstract inferenzVoll(session: LiveSession): boolean;

  protected steerImpl(sessionId: string, input: SteerInput, actor?: string, meta?: SteerMeta): Promise<Ack> {
    return this.steerUC.steer(sessionId, input, actor, meta);
  }

  protected steerNow(sessionId: string, input: SteerInput, actor?: string, meta?: SteerMeta): Promise<Ack> {
    return this.steerUC.steerNow(sessionId, input, actor, meta);
  }

  protected configure(session: LiveSession, input: Extract<SteerInput, { kind: "configure" }>, actor?: string): Promise<Ack> {
    return this.steerUC.configure(session, input, actor);
  }

  /** The user's own input as a chat message — as typed, without the skill
   * chain the hub puts in front for the provider. The hub is the one source
   * for these; adapters no longer echo prompts as `user` events. */
  protected override async emitPrompt(session: LiveSession, text: string, actor?: string, attachments?: readonly PromptAttachment[]): Promise<void> {
    if (!session.record.handoverFrom) {
      if (!session.record.title) session.record.title = sessionTitle(text);
      session.record.originIntent ??= await this.sessionOrigin(session.record) ?? originFromPrompt(text);
    }
    session.titlePrompt ??= text;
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

  protected commitSteer(session: LiveSession, meta: SteerMeta | undefined, foreignWriter: string | null, actor?: string): Promise<void> {
    return this.steerUC.commitSteer(session, meta, foreignWriter, actor);
  }

  protected override submitAndWait(
    session: LiveSession,
    meta: SteerMeta | undefined,
    foreignWriter: string | null,
    actor: string | undefined,
    steerKind: SteerInput["kind"],
    submit: () => Promise<Ack>,
  ): Promise<Ack> {
    return this.steerUC.submitAndWait(session, meta, foreignWriter, actor, steerKind, submit);
  }

  protected releaseInFlight(sessionId: string, inputId: string | undefined): void {
    this.steerUC.releaseInFlight(sessionId, inputId);
  }

  protected inputInFlight(sessionId: string, inputId: string): boolean {
    return this.steerUC.inputInFlight(sessionId, inputId);
  }
}
