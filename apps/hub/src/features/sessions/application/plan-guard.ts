/**
 * ADR-0181: der Hub hält die To-do-Liste ehrlich — für jedes Harness gleich.
 *
 * Gemessen (sim/P0050): 180 Werkzeugaufrufe, vier Aktualisierungen, am Ende zehn Punkte auf „läuft“. Eine Regel am Anfang
 * reicht nicht. Deshalb vier Erinnerungen:
 *  - **während der Arbeit**, wenn die Liste zu viele Werkzeuge lang stillsteht oder es keine gibt. Nur wo der Adapter
 *    Nachrichten im laufenden Zug annimmt (`midTurnInput`);
 *  - **sofort**, wenn eine neu geschriebene Liste offene Punkte verloren hat (Aufgaben-Werkzeuge ersetzen immer die ganze Liste);
 *  - **beim ersten Code-Edit**, wenn in der Antwort noch kein Plan steht (ADR-0201), höchstens einmal je Auftrag;
 *  - **vor dem Zugende**, wenn Punkte offen sind. Der Zug gilt erst danach als beendet, also auch Meldung und Status.
 * Der Hub ändert die Liste nie selbst. Der Stand hier ist flüchtig: Nach einem Neustart zählt er von vorn.
 */
import { isLoopAdapter, isPlanTool, planCounts, planList, planToolName, SESSION_PLAN_REMINDER, SESSION_PLAN_UPDATED, type Ack, type EmittedEvent, type NormalizedEvent, type SessionTask } from "@ancientvoid/contracts";
import { callText, changesCode, showsPlan } from "../domain/code-edit.ts";
import { lostTasks } from "../domain/session-plan.ts";
import type { LiveSession } from "../domain/session-state.ts";

/** So viele Werkzeugaufrufe ohne neuen Stand lösen eine Erinnerung aus; jede ignorierte verdoppelt den Abstand, höchstens vierfach. */
export const PLAN_REMIND_AFTER = 12;
/** Höchstens so oft je Auftrag hält der Hub ein Zugende an, und nur, solange sich etwas bewegt. */
const PLAN_TURN_CHECKS = 3;
const HEAD = "[AncientVoid] Automatische Erinnerung des Hubs, keine Nachricht des Menschen.";

interface Watch {
  /** Werkzeugaufrufe seit dem letzten Stand der Liste. */
  since: number;
  /** Werkzeugaufrufe seit der letzten Nachricht des Menschen. */
  tools: number;
  ignored: number;
  /** Kam in diesem Auftrag schon ein Stand? */
  kept: boolean;
  askedForList: boolean;
  /** Steht in diesem Auftrag ein Plan in der Antwort, oder wurde schon danach gefragt? */
  planned: boolean;
  checks: number;
  doneAtCheck: number;
  /** Der nächste kurze Text ist die Quittung auf die Prüfung am Zugende. */
  awaitingReceipt: boolean;
  /** Der letzte gesehene Stand; er überdauert eine neue Nachricht des Menschen. */
  tasks?: readonly SessionTask[];
}
const fresh = (): Watch => ({ since: 0, tools: 0, ignored: 0, kept: false, askedForList: false, planned: false, checks: 0, doneAtCheck: -1, awaitingReceipt: false });

export interface PlanGuardDeps {
  midTurn: (session: LiveSession) => boolean;
  /** Der fertige Befehl für Harnesse ohne Aufgaben-Werkzeug, sonst null. */
  call: (session: LiveSession) => string | null;
  /** ADR-0192: Pfad von `plan-vor-code`; ohne ihn erinnert niemand an einen Plan. */
  planGuide?: string | undefined;
  queued: (sessionId: string) => number;
  send: (session: LiveSession, text: string) => Promise<Ack>;
  emit: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
  warn: (msg: string, fields: Record<string, unknown>) => void;
}

export class PlanGuard {
  private readonly deps: PlanGuardDeps;
  private readonly watches = new WeakMap<LiveSession, Watch>();
  constructor(deps: PlanGuardDeps) {
    this.deps = deps;
  }

  private watch(session: LiveSession): Watch {
    const known = this.watches.get(session);
    if (known) return known;
    const watch = fresh();
    this.watches.set(session, watch);
    return watch;
  }

  /** Neue Ereignisse mitzählen; synchron, die Erinnerung geht daneben hinaus. */
  observe(session: LiveSession, events: readonly NormalizedEvent[]): void {
    if (session.technical === true || isLoopAdapter(session.record.adapter)) return;
    const watch = this.watch(session);
    const tasks = session.plan?.plan?.tasks ?? [];
    const lost = lostTasks(watch.tasks ?? [], tasks);
    if (session.plan !== undefined) watch.tasks = tasks;
    let unplanned = false;
    for (const event of events) {
      if (event.type === "user") Object.assign(watch, fresh());
      else if (event.payload.kind === SESSION_PLAN_UPDATED) Object.assign(watch, { since: 0, ignored: 0, kept: true });
      else if (event.type === "assistant" && showsPlan(String(event.payload.text ?? event.summary))) watch.planned = true;
      else if (event.type === "tool_use" && !isPlanTool(planToolName(event.payload))) {
        watch.since++;
        watch.tools++;
        // Lange Zwischentexte kommen bei manchen Anbietern nur gekürzt an (sim/P0096): Der Plan in der Stand-Datei zählt auch.
        if (showsPlan(callText(event.payload).replace(/\\+n/g, "\n"))) watch.planned = true;
        unplanned ||= !watch.planned && changesCode(event.payload);
      }
    }
    if (unplanned && this.deps.planGuide && this.reachable(session)) {
      watch.planned = true;
      const text = `${HEAD} Du änderst Programmcode, aber in deiner Antwort steht noch kein Plan. Halte jetzt an, lies \`${this.deps.planGuide}\`, suche im Web nach dem Stand der Technik und schreib den Plan mit Ziel, Recherche, NICHT, Schritten und Nachweis sichtbar in deine Antwort. Arbeite erst danach weiter. Gehört die Änderung zu einem Plan, der schon dasteht, oder ist sie eine einzelne Tippfehlerzeile, ignoriere das.`;
      return void this.remind(session, text, { reason: "no_plan" });
    }
    if (lost.length === 0 && watch.since < PLAN_REMIND_AFTER * Math.min(4, 2 ** watch.ignored)) return;
    if (!this.reachable(session)) return;
    if (lost.length > 0) {
      const text = `${HEAD} Aus deiner To-do-Liste sind offene Punkte verschwunden:\n${lost.map((t) => `- ${t.title}`).join("\n")}\nGehören sie noch zum Auftrag, nimm sie wieder auf. Hast du sie bewusst gestrichen, ignoriere das. Arbeite danach normal weiter, ohne darauf zu antworten.${this.how(session)}`;
      return void this.remind(session, text, { reason: "lost", open: lost.length });
    }
    const { running, open } = planCounts(tasks);
    const missing = running + open === 0;
    if (missing && (watch.kept || watch.askedForList)) return;
    const { since } = watch;
    Object.assign(watch, { since: 0, ignored: watch.ignored + 1, ...(missing ? { askedForList: true } : {}) });
    const text = missing
      ? `${HEAD} Du arbeitest seit ${since} Werkzeugaufrufen ohne To-do-Liste. Hat der Auftrag mehrere Schritte, leg sie jetzt an, mit dem Stand von jetzt: Erledigtes abgehakt, genau ein Punkt läuft. Hat er nur einen, ignoriere das. Arbeite danach normal weiter, ohne darauf zu antworten.${this.how(session)}`
      : `${HEAD} Deine To-do-Liste steht seit ${since} Werkzeugaufrufen still. Hake jetzt ab, was fertig ist, und lass genau einen Punkt laufen. Arbeite danach normal weiter, ohne darauf zu antworten.\n${this.list(session)}${this.how(session)}`;
    void this.remind(session, text, { reason: missing ? "missing" : "stale", since, open: running + open });
  }

  /** Nimmt der Agent jetzt, mitten im Zug, eine Nachricht an? */
  private reachable(session: LiveSession): boolean {
    return session.record.status === "working" && session.mainTurnIdle !== true && Boolean(session.handle) && this.deps.midTurn(session);
  }

  /** Vor dem Zugende: true, wenn der Agent erst seine Liste klärt und der Zug weiterläuft. */
  async holdsTurnEnd(session: LiveSession): Promise<boolean> {
    const watch = this.watches.get(session);
    if (!watch || !session.handle || (watch.tools === 0 && !watch.kept) || this.deps.queued(session.record.id) > 0) return false;
    const { done, running, open } = planCounts(session.plan?.plan?.tasks ?? []);
    if (running + open === 0 || watch.checks >= PLAN_TURN_CHECKS || (watch.checks > 0 && done <= watch.doneAtCheck)) return false;
    Object.assign(watch, { checks: watch.checks + 1, doneAtCheck: done, since: 0, awaitingReceipt: true });
    const text = `${HEAD} Du willst aufhören, aber deine To-do-Liste hat ${running + open} offene Punkte. Geh sie durch: Ist ein Punkt erledigt, hake ihn ab. Ist er wirklich offen und hindert dich nichts, erledige ihn jetzt. Wartest du auf den Menschen, lass ihn offen. Hast du nur abgehakt oder wartest du, antworte nur mit OK, wiederhole nichts.\n${this.list(session)}${this.how(session)}`;
    const sent = await this.remind(session, text, { reason: "turn_end", open: running + open });
    if (!sent) watch.awaitingReceipt = false;
    return sent;
  }

  /** Das „OK“ auf die Prüfung ist keine Antwort an den Menschen: Es bleibt im Verlauf, aber nicht als Nachricht. */
  receipts(session: LiveSession, events: readonly EmittedEvent[]): readonly EmittedEvent[] {
    const watch = this.watches.get(session);
    if (!watch?.awaitingReceipt) return events;
    return events.map((event) => {
      if (event.type !== "assistant") return event;
      watch.awaitingReceipt = false;
      const text = String((event.payload as { text?: unknown } | undefined)?.text ?? event.summary).trim();
      return /^\W*ok(ay)?\W*$/i.test(text) ? { type: "system", summary: "To-do-Liste geprüft", payload: { kind: "session.plan_checked" } } : event;
    });
  }

  private list(session: LiveSession): string {
    return planList(session.plan?.plan?.tasks ?? []);
  }

  private how(session: LiveSession): string {
    const call = this.deps.call(session);
    return call ? `\nBefehl: ${call}.` : "";
  }

  private async remind(session: LiveSession, text: string, payload: Record<string, unknown>): Promise<boolean> {
    try {
      const ack = await this.deps.send(session, text);
      await this.deps.emit(session, SESSION_PLAN_REMINDER, { ...payload, ok: ack.ok });
      return ack.ok;
    } catch (err) {
      this.deps.warn("plan reminder failed", { sessionId: session.record.id, err: String(err) });
      return false;
    }
  }
}
