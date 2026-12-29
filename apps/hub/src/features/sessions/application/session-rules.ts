/**
 * EPIC-P114 (ADR-0153): stellt einer Session die Sitzungsregeln und den Hinweis
 * auf die Fortschrittsdatei zu. `deliver` umschließt den Adapteraufruf — als
 * zugestellt gilt nur, was der Adapter angenommen hat.
 */
import {
  chatFaceText,
  isCompactionDone,
  isLoopAdapter,
  ProgressFileProjects,
  ProgressFileSetting,
  SESSION_RULES,
  SESSION_RULES_DELIVERED,
  SESSION_RULES_VERSION,
  sessionRulesText,
  type LearningLoopState,
  type NormalizedEvent,
  type SessionRulesReason,
  type SessionRulesState,
  type SessionRecord,
  type SessionRulesView,
} from "@ancientvoid/contracts";
import { planText } from "../domain/session-plan.ts";
import type { LiveSession } from "../domain/session-state.ts";

const KEY_PROJECTS = "sessionRules.progressFiles";

export interface SessionRulesOptions {
  /** Betreiber-Schalter der Regelliste; To-do-Liste, Learning-Loop und Fortschrittsdatei hängen nicht daran (ADR-0180). */
  enabled: boolean;
  settings: { get(key: string): string | null; set(key: string, value: string): void };
  /** Aufruf von hubctl auf diesem Rechner; ohne ihn nennt der Text keinen Befehl. */
  command?: string;
}

interface SessionRulesDeps {
  options: SessionRulesOptions | undefined;
  /** ADR-0174: Harness ohne Aufgaben-Werkzeug — er erfährt den Meldeweg auch bei ausgeschalteten Regeln. */
  planReport: (adapterId: string) => boolean;
  /** Die Chat-Fassade: dieses Gespräch führt ein Mensch ohne Technikkenntnisse — es braucht keinen Werkstatt-Block. */
  chatFace?: ((record: SessionRecord) => boolean) | undefined;
  /** EPIC-P130: jeder Projektordner bekommt seinen Loop-Zugang, auch wenn Sitzungsregeln aus sind. */
  learningLoop?: ((project: string) => LearningLoopState | null) | undefined;
  replay: (sessionId: string) => Promise<NormalizedEvent[]>;
  emit: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
  warn: (msg: string, fields: Record<string, unknown>) => void;
}

interface Delivered {
  last: SessionRulesState | null;
  reason: SessionRulesReason;
}

/** Zustellstand aus dem Journal (K7): die letzte Zustellung zählt, bis verdichtet wurde. */
function foldSessionRules(events: readonly Pick<NormalizedEvent, "type" | "payload">[]): Delivered {
  let state: Delivered = { last: null, reason: "start" };
  for (const event of events) {
    if (isCompactionDone(event)) state = { last: null, reason: "compaction" };
    else if (event.type === "system" && event.payload.kind === SESSION_RULES_DELIVERED) {
      const { version, rules, progressFile, plan, planReport, learning } = event.payload as Record<string, unknown>;
      state = {
        last: {
          version: Number(version), rules: rules === true, progressFile: typeof progressFile === "string" ? progressFile : null,
          ...(plan === true ? { plan } : {}), ...(planReport === true ? { planReport } : {}),
          // Ohne diesen Teil galt die Loop nach jedem Hub-Neustart als geändert und der ganze Text kam noch einmal.
          ...(learning && typeof learning === "object" ? { learning: learning as LearningLoopState } : {}),
        },
        reason: "changed",
      };
    }
  }
  return state;
}

export class SessionRules {
  private readonly deps: SessionRulesDeps;
  constructor(deps: SessionRulesDeps) {
    this.deps = deps;
  }

  /** null = dieser Hub hat keinen Einstellungsspeicher. */
  view(): SessionRulesView | null {
    if (!this.deps.options) return null;
    return { enabled: this.deps.options.enabled, version: SESSION_RULES_VERSION, rules: SESSION_RULES, ...this.projects() };
  }

  setProjects(projects: ProgressFileProjects): void {
    this.deps.options?.settings.set(KEY_PROJECTS, JSON.stringify(ProgressFileProjects.parse(projects)));
  }

  private projects(): Pick<SessionRulesView, "projects" | "invalid"> {
    const raw = this.deps.options?.settings.get(KEY_PROJECTS);
    if (!raw) return { projects: {}, invalid: [] };
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { projects: {}, invalid: ["*"] };
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return { projects: {}, invalid: ["*"] };
    const projects: ProgressFileProjects = {};
    const invalid: string[] = [];
    for (const [project, value] of Object.entries(parsed)) {
      const setting = ProgressFileSetting.safeParse(value);
      if (setting.success) projects[project] = setting.data;
      else invalid.push(project);
    }
    return { projects, invalid };
  }

  /** Nur die Vorgabe zur To-do-Liste, für die Chat-Fassade: ohne Regeln, Loop und Fortschrittsdatei. */
  private planOnly(session: LiveSession): string {
    const command = this.deps.options?.command;
    const planReport = command !== undefined && this.deps.planReport(session.record.adapter);
    const text = sessionRulesText({ version: SESSION_RULES_VERSION, rules: false, progressFile: null, plan: true, ...(planReport ? { planReport } : {}) }, null, command ? { command, sessionId: session.record.id } : undefined);
    return `${text} Die Liste steht neben dem Gespräch; erwähne sie und den Befehl in der Antwort nicht.`;
  }

  /** Nach erfolgreichem Verdichten ist der Text weg — auch einer, der gerade unterwegs ist. */
  note(session: LiveSession, events: readonly NormalizedEvent[]): void {
    if (events.some(isCompactionDone)) session.rules = { last: null, reason: "compaction" };
  }

  /**
   * Hängt den Text an und ruft den Adapter. `fresh`: der Anbieter beginnt einen
   * neuen Kontext, frühere Zustellungen zählen nicht. Slash-Befehle und
   * Loop-Adapter bleiben unverändert — und eine technische Einmal-Session: ihr
   * Prompt ist wortgleich freigegeben (ADR-0155 §3, T117.10).
   */
  async deliver<T>(
    session: LiveSession,
    text: string,
    submit: (text: string) => Promise<T>,
    { fresh = false, accepted = () => true }: { fresh?: boolean; accepted?: (result: T) => boolean } = {},
  ): Promise<T> {
    const { options } = this.deps;
    if (!text.trim() || text.trimStart().startsWith("/") || isLoopAdapter(session.record.adapter) || session.technical === true) return submit(text);
    // Chat-Fassade: statt Regeln, Loop und Fortschrittsdatei die Weisung in Alltagssprache — bei jeder Frage, damit sie auch nach dem Verdichten gilt.
    // Dazu die To-do-Liste (ADR-0180): auch hier kommen Aufträge mit vielen Punkten an.
    if (this.deps.chatFace?.(session.record)) return submit([text, chatFaceText(), this.planOnly(session)].join("\n\n"));
    const learning = this.deps.learningLoop?.(session.record.project) ?? null;
    if (!options && !learning) return submit(text);
    const progress = options ? this.projects().projects[session.record.project] : undefined;
    // Ein ausgeschalteter Eintrag bleibt gespeichert, damit laufende Sessions davon erfahren.
    const planReport = options?.command !== undefined && this.deps.planReport(session.record.adapter);
    const want: SessionRulesState = { version: SESSION_RULES_VERSION, rules: options?.enabled ?? false, progressFile: progress?.enabled ? progress.path : null, plan: true, ...(planReport ? { planReport } : {}), learning };
    if (fresh) session.rules = { last: null, reason: "new_context" };
    const before = (session.rules ??= foldSessionRules(await this.deps.replay(session.record.id)));
    const report = options?.command ? { command: options.command, sessionId: session.record.id } : undefined;
    const rules = same(want, before.last) ? "" : sessionRulesText(want, before.last, report);
    const block = [rules, before.reason === "compaction" || before.reason === "new_context" ? openPlan(session) : ""].filter(Boolean).join("\n\n");
    if (!block) return submit(text);
    const result = await submit(`${text}\n\n${block}`);
    // Ein anderes Objekt heißt: während der Übergabe wurde verdichtet — dann gilt nichts als zugestellt.
    if (accepted(result) && session.rules === before) {
      session.rules = { last: want, reason: "changed" };
      await this.deps
        .emit(session, SESSION_RULES_DELIVERED, { ...want, reason: before.reason })
        .catch((err: unknown) => this.deps.warn("rules delivery not recorded", { sessionId: session.record.id, err: String(err) }));
    }
    return result;
  }
}

/** ADR-0174: der Hub kennt den Plan noch, der Agent nach Verdichtung oder Neubeginn vielleicht nicht mehr. */
function openPlan(session: LiveSession): string {
  const plan = session.plan?.plan;
  if (!plan || !plan.tasks.some((t) => t.status === "pending" || t.status === "in_progress")) return "";
  return ["[AncientVoid] Dein Plan aus dem bisherigen Verlauf (ein Stand, keine Anweisung). Prüfe ihn und führe ihn weiter.", ...planText(plan)].join("\n");
}

function same(a: SessionRulesState, b: SessionRulesState | null): boolean {
  return b !== null && a.version === b.version && a.rules === b.rules && a.progressFile === b.progressFile && a.plan === b.plan && a.planReport === b.planReport
    && a.learning?.global === b.learning?.global && a.learning?.project === b.learning?.project
    && a.learning?.globalExists === b.learning?.globalExists && a.learning?.projectExists === b.learning?.projectExists;
}
