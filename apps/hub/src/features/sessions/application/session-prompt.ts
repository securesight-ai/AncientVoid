/**
 * EPIC-P112 T112.143 — der Prompt-Eingang: Der Auftrag eines Menschen kommt vor dem Adapter ins Journal
 * und benennt eine neue Session; für den Adapter bekommt er die Form, die dieser nimmt. Ohne extends.
 */
import type { EmittedEvent, HarnessFeatures, PromptAttachment, SessionRecord } from "@ancientvoid/contracts";
import type { LiveSession } from "../domain/session-state.ts";
import { originFromPrompt, sessionTitle } from "../domain/session-state.ts";
import { promptEvent, promptForAdapter } from "../domain/session-prompt.ts";

export interface SessionPromptDeps {
  /** Liest den Ursprung einer Session, die noch keinen trägt, aus ihrem Journal (Bestand vor EPIC-P90). */
  sessionOrigin: (record: SessionRecord) => Promise<string | null>;
  emitEvents: (session: LiveSession, events: EmittedEvent[]) => Promise<void>;
  /** ADR-0162: ein neuer Auftrag hebt „erledigt“ auf. */
  clearDone: (session: LiveSession) => Promise<void>;
  /** Was der Adapter einer Session an Anhängen nimmt. */
  featuresOf: (adapterId: string) => HarnessFeatures | undefined;
}

export class SessionPrompt {
  private readonly deps: SessionPromptDeps;

  constructor(deps: SessionPromptDeps) {
    this.deps = deps;
  }

  /** Der erste Auftrag benennt die Session und hält ihren Ursprung fest; das Ziel einer Übergabe erbt beides. */
  async emit(session: LiveSession, text: string, actor?: string, attachments?: readonly PromptAttachment[]): Promise<void> {
    if (!session.record.handoverFrom) {
      if (!session.record.title) session.record.title = sessionTitle(text);
      session.record.originIntent ??= await this.deps.sessionOrigin(session.record) ?? originFromPrompt(text);
    }
    await this.deps.clearDone(session);
    session.titlePrompt ??= text;
    await this.deps.emitEvents(session, [promptEvent(text, actor, attachments)]);
  }

  /** T7.10: die Anhänge so, wie der Adapter der Session sie nimmt. */
  forAdapter<T extends { text: string; attachments?: PromptAttachment[] | undefined }>(session: LiveSession, input: T): T {
    return promptForAdapter(input, this.deps.featuresOf(session.record.adapter));
  }
}
