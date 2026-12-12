/**
 * EPIC-P112 T112.48 — Gruppe A (Titel), ohne extends.
 */
import type { NormalizedEvent } from "@ancientvoid/contracts";
import type { LiveSession } from "../domain/session-state.ts";
import { askTitleModel } from "./ask-title-model.ts";
import type { EventLog, TitleModelConfig } from "./ports.ts";

export interface SessionTitlesDeps {
  titleModel: TitleModelConfig | undefined;
  store: EventLog;
  persist: (record: LiveSession["record"]) => void;
  emitSystem: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
  loggerWarn: (msg: string, fields: Record<string, unknown>) => void;
}

export class SessionTitles {
  private readonly deps: SessionTitlesDeps;

  constructor(deps: SessionTitlesDeps) {
    this.deps = deps;
  }

  async requestFocusTitle(sessionId: string): Promise<string | null> {
    if (!this.deps.titleModel) throw new Error("Kein Modell für Namensvorschläge konfiguriert");
    const events = await this.deps.store.replay(sessionId);
    const prompt = events.findLast((entry) => entry.type === "user" && typeof entry.payload.text === "string")?.payload.text;
    const answer = events.findLast((entry) => entry.type === "assistant" && typeof entry.payload.text === "string")?.payload.text;
    return typeof prompt === "string" && prompt.trim()
      ? askTitleModel(this.deps.titleModel, prompt, typeof answer === "string" ? answer : "")
      : null;
  }

  maybeTitleWithModel(session: LiveSession, events: readonly NormalizedEvent[]): void {
    if (
      !this.deps.titleModel ||
      session.aiTitleTried ||
      session.record.handoverFrom ||
      session.record.focus ||
      session.record.titleSource !== "auto"
    ) {
      return;
    }
    const answer = events.find(
      (e) =>
        e.type === "assistant" &&
        typeof (e.payload as { text?: unknown }).text === "string" &&
        (e.payload as { text: string }).text.trim(),
    );
    const prompt = session.titlePrompt ?? session.record.title;
    if (!answer || !prompt) return;
    session.aiTitleTried = true;
    const text = (answer.payload as { text: string }).text;
    const model = this.deps.titleModel;
    void (async () => {
      const title = await askTitleModel(model, prompt, text);
      if (!title || session.record.focus || session.record.titleSource !== "auto") return;
      session.record.title = title;
      session.record.titleSource = "ai";
      session.record.updatedAt = new Date().toISOString();
      this.deps.persist(session.record);
      await this.deps.emitSystem(session, "session.titled", { title, source: "ai" });
    })().catch((err) =>
      this.deps.loggerWarn("ai title failed", {
        sessionId: session.record.id,
        err: err instanceof Error ? err.message : String(err),
      }),
    );
  }
}
