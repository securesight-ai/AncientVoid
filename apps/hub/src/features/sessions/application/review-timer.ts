/**
 * ADR-0193: Hat der Agent das Review angeboten und reagiert fünf Minuten lang niemand, schickt der Hub den festen
 * Review-Auftrag ab — höchstens einmal je Nachricht des Menschen, damit keine Kette ohne Menschen entsteht.
 *
 * Die Antwort entscheidet nur, OB der Timer läuft; gesendet wird immer `REVIEW_AUTO_TEXT` (PRD §8.5). Jeder Schritt steht
 * als `session.review_timer` im Journal: Die Oberfläche zeigt daraus den Countdown, und nach einem Hub-Neustart stellt
 * `recover` den Timer aus denselben Ereignissen wieder her (K7).
 */
import {
  actorKind,
  isLoopAdapter,
  REVIEW_AUTO_TEXT,
  REVIEW_TIMER_ACTOR,
  reviewOffered,
  SESSION_REVIEW_TIMER,
  type Ack,
  type NormalizedEvent,
  type ReviewLanguage,
  type ReviewTimerEvent,
} from "@ancientvoid/contracts";
import type { LiveSession } from "../domain/session-state.ts";

export interface ReviewTimerDeps {
  delayMs: number;
  now: () => number;
  /** Schickt den Auftrag wie ein Prompt, Absender `REVIEW_TIMER_ACTOR`. */
  send: (session: LiveSession, text: string) => Promise<Ack>;
  emit: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
  warn: (msg: string, fields: Record<string, unknown>) => void;
}

interface Watch {
  /** Letzte Antwort seit der letzten Nachricht. */
  last: string | null;
  /** Seit der letzten Nachricht des Menschen schon einmal automatisch geschickt. */
  used: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

type CancelReason = Extract<ReviewTimerEvent, { state: "cancelled" }>["reason"];

const textOf = (event: Pick<NormalizedEvent, "payload" | "summary">): string => {
  const text = (event.payload as { text?: unknown }).text;
  return typeof text === "string" ? text : event.summary;
};

export class ReviewTimer {
  private readonly deps: ReviewTimerDeps;
  private readonly watches = new WeakMap<LiveSession, Watch>();
  constructor(deps: ReviewTimerDeps) {
    this.deps = deps;
  }

  private watch(session: LiveSession): Watch {
    let watch = this.watches.get(session);
    if (!watch) {
      watch = { last: null, used: false, timer: null };
      this.watches.set(session, watch);
    }
    return watch;
  }

  private skip(session: LiveSession): boolean {
    return session.technical === true || isLoopAdapter(session.record.adapter);
  }

  /** Neue Ereignisse mitlesen; synchron, Senden und Journal laufen daneben. */
  observe(session: LiveSession, events: readonly NormalizedEvent[]): void {
    if (this.skip(session)) return;
    const watch = this.watch(session);
    for (const event of events) {
      if (event.type === "user") {
        const actor = (event.payload as { actor?: unknown }).actor;
        const label = typeof actor === "string" ? actor : null;
        if (label === REVIEW_TIMER_ACTOR) continue;
        if (actorKind(label) === "human") watch.used = false;
        this.cancel(session, actorKind(label) === "human" ? "human_input" : "turn_started");
        watch.last = null;
      } else if (event.type === "assistant") {
        watch.last = textOf(event);
      } else if (event.type === "system" && event.payload.kind === "session.turn_end") {
        this.arm(session);
      }
    }
  }

  /** Der Mensch tippt „Abbrechen“; true, wenn ein Timer lief. */
  cancelByHuman(session: LiveSession): boolean {
    return this.cancel(session, "human_cancel");
  }

  /** Nach einem Hub-Neustart: Timer aus dem Journal wiederherstellen (K7). */
  recover(session: LiveSession, events: readonly NormalizedEvent[]): void {
    if (this.skip(session)) return;
    const watch = this.watch(session);
    let armed: { dueAt: number; language: ReviewLanguage } | null = null;
    for (const event of events) {
      if (event.type === "user") {
        const actor = (event.payload as { actor?: unknown }).actor;
        if (actor === REVIEW_TIMER_ACTOR) continue;
        if (actorKind(typeof actor === "string" ? actor : null) === "human") watch.used = false;
        armed = null;
      } else if (event.type === "system" && event.payload.kind === SESSION_REVIEW_TIMER) {
        const { state, dueAt, language } = event.payload as Record<string, unknown>;
        if (state === "armed" && typeof dueAt === "string" && (language === "de" || language === "en")) armed = { dueAt: Date.parse(dueAt), language };
        else armed = null;
        if (state === "fired") watch.used = true;
      }
    }
    if (armed) this.start(session, armed.language, Math.max(0, armed.dueAt - this.deps.now()));
  }

  private arm(session: LiveSession): void {
    const watch = this.watch(session);
    if (watch.used || watch.timer || !watch.last) return;
    const language = reviewOffered(watch.last);
    if (!language) return;
    const dueAt = new Date(this.deps.now() + this.deps.delayMs).toISOString();
    this.start(session, language, this.deps.delayMs);
    void this.record(session, { state: "armed", dueAt, language });
  }

  private start(session: LiveSession, language: ReviewLanguage, delay: number): void {
    const watch = this.watch(session);
    if (watch.timer) clearTimeout(watch.timer);
    watch.timer = setTimeout(() => void this.fire(session, language), delay);
    watch.timer.unref?.();
  }

  private async fire(session: LiveSession, language: ReviewLanguage): Promise<void> {
    const watch = this.watch(session);
    watch.timer = null;
    // Nur eine ruhende Session bekommt den Auftrag; sonst hat inzwischen etwas anderes begonnen.
    if (session.record.status !== "idle" || session.record.archived || session.recovering) {
      await this.record(session, { state: "cancelled", reason: session.record.archived ? "session_ended" : "turn_started" });
      return;
    }
    watch.used = true;
    let ok = false;
    try {
      ok = (await this.deps.send(session, REVIEW_AUTO_TEXT[language])).ok;
    } catch (err) {
      this.deps.warn("review timer send failed", { sessionId: session.record.id, err: String(err) });
    }
    await this.record(session, { state: "fired", ok });
  }

  private cancel(session: LiveSession, reason: CancelReason): boolean {
    const watch = this.watch(session);
    if (!watch.timer) return false;
    clearTimeout(watch.timer);
    watch.timer = null;
    void this.record(session, { state: "cancelled", reason });
    return true;
  }

  private async record(session: LiveSession, event: ReviewTimerEvent): Promise<void> {
    await this.deps.emit(session, SESSION_REVIEW_TIMER, { ...event }).catch((err: unknown) => this.deps.warn("review timer not recorded", { sessionId: session.record.id, err: String(err) }));
  }
}
