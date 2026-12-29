/**
 * EPIC-P112 T112.48 — Gruppe A (Titel), ohne extends.
 */
import { actorKind, assistantMessages, type NormalizedEvent, type SessionRecord } from "@ancientvoid/contracts";
import type { LiveSession } from "../domain/session-state.ts";
import { askTitleModel } from "./ask-title-model.ts";
import type { EventLog, TitleModelConfig } from "./ports.ts";

export interface SessionTitlesDeps {
  titleModel: TitleModelConfig | undefined;
  store: EventLog;
  persist: (record: LiveSession["record"]) => void;
  emitSystem: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
  loggerWarn: (msg: string, fields: Record<string, unknown>) => void;
  /** Für den Fokusvorschlag: der Stand aus der Datenbank, die lebende oder angehaltene Session und ihre Kette. */
  require: (sessionId: string) => SessionRecord;
  live: (sessionId: string) => LiveSession | undefined;
  openStopped: (sessionId: string) => LiveSession | undefined;
  chainWork: <T>(sessionId: string, work: () => Promise<T>) => Promise<T>;
  /**
   * EPIC-P112 (Chat-Flaeche): eine Unterhaltung darf ihren kurzen Satz aus dem Inhalt erneut
   * bekommen — etwa eine Unterhaltung in der Chat-Flaeche nach einer laengeren Pause. Die Flaeche
   * entscheidet, welche Unterhaltungen das betrifft; ein von Menschen gesetzter Name wird dadurch
   * nie angefasst, weil der nur als von Menschen gesetzt zaehlt.
   */
  mayRetitle?: (record: SessionRecord) => boolean;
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
    // BUG-0471: die letzte Antwort ist eine Nachricht, nicht ihr letzter Abschnitt.
    const answer = assistantMessages(events).findLast((entry) => entry.type === "assistant" && typeof entry.payload.text === "string")?.payload.text;
    return typeof prompt === "string" && prompt.trim()
      ? askTitleModel(this.deps.titleModel, prompt, typeof answer === "string" ? answer : "")
      : null;
  }

  maybeTitleWithModel(session: LiveSession, events: readonly NormalizedEvent[]): void {
    if (!this.deps.titleModel || session.record.handoverFrom || session.record.focus) return;
    // Nur ein automatisch gehaltener Name darf sich aendern; was ein Mensch gesetzt hat, bleibt stehen.
    const quelle = session.record.titleSource;
    if (quelle !== "auto" && quelle !== "ai") return;
    // Nach einer laengeren Pause bekommt eine Chat-Unterhaltung ihren kurzen Satz aus dem Inhalt neu.
    const erneuern = quelle === "ai" && this.deps.mayRetitle?.(session.record) === true && this.pauseBefore(events);
    if (session.aiTitleTried && !erneuern) return;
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
      if (!title || session.record.focus || (quelle === "auto" && session.record.titleSource !== "auto")) return;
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

  /**
   * Die Pause zwischen den letzten beiden Fragen: ab einer halben Stunde gilt der Anlauf als
   * neuer Anfang, und der Satz aus dem Inhalt darf frischer werden.
   */
  private pauseBefore(events: readonly NormalizedEvent[]): boolean {
    const Fragen = events
      .filter((e) => e.type === "user")
      .map((e) => Date.parse(e.ts))
      .filter((ms) => !Number.isNaN(ms));
    if (Fragen.length < 2) return false;
    const jetzt = Fragen[Fragen.length - 1] ?? 0;
    const davor = Fragen[Fragen.length - 2] ?? jetzt;
    return jetzt - davor >= 30 * 60_000;
  }

  /**
   * EPIC-P112 T112.143: nur Menschen (und die Flotte) lassen sich einen Fokus vorschlagen. Das Modell liest
   * außerhalb der Kette; gesetzt wird in ihr, und nur, wenn inzwischen niemand den Fokus geändert hat.
   */
  async suggestFocus(sessionId: string, actor?: string): Promise<SessionRecord> {
    if (actorKind(actor) !== "human" && actorKind(actor) !== "fleet") {
      throw new Error("Nur Menschen dürfen einen Fokus vorschlagen lassen.");
    }
    const original = this.deps.require(sessionId);
    const currentFocus = JSON.stringify(original.focus ?? null);
    const title = await this.requestFocusTitle(sessionId);
    if (!title) throw new Error("Kein Fokusvorschlag verfügbar");
    return this.deps.chainWork(sessionId, async () => {
      const live = this.deps.live(sessionId) ?? this.deps.openStopped(sessionId);
      const record = live?.record ?? this.deps.require(sessionId);
      if (JSON.stringify(record.focus ?? null) !== currentFocus) {
        throw new Error("Der Fokus wurde während der Anfrage geändert.");
      }
      record.focus = { text: title, source: "model", setAt: new Date().toISOString() };
      if (live) await this.deps.emitSystem(live, "session.focus", { focus: record.focus });
      this.deps.persist(record);
      return record;
    });
  }
}
