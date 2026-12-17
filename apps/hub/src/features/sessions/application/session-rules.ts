/**
 * EPIC-P114 (ADR-0153): stellt einer Session die Sitzungsregeln und den Hinweis
 * auf die Fortschrittsdatei zu. `deliver` umschließt den Adapteraufruf — als
 * zugestellt gilt nur, was der Adapter angenommen hat.
 */
import {
  isCompactionDone,
  isLoopAdapter,
  ProgressFileProjects,
  ProgressFileSetting,
  SESSION_RULES,
  SESSION_RULES_DELIVERED,
  SESSION_RULES_VERSION,
  sessionRulesText,
  type NormalizedEvent,
  type SessionRulesReason,
  type SessionRulesState,
  type SessionRulesView,
} from "@ancientvoid/contracts";
import type { LiveSession } from "../domain/session-state.ts";

const KEY_PROJECTS = "sessionRules.progressFiles";

export interface SessionRulesOptions {
  /** Betreiber-Schalter; die Fortschrittsdatei hängt nicht daran. */
  enabled: boolean;
  settings: { get(key: string): string | null; set(key: string, value: string): void };
}

interface SessionRulesDeps {
  options: SessionRulesOptions | undefined;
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
      const { version, rules, progressFile } = event.payload as Record<string, unknown>;
      state = {
        last: { version: Number(version), rules: rules === true, progressFile: typeof progressFile === "string" ? progressFile : null },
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
    if (!options || !text.trim() || text.trimStart().startsWith("/") || isLoopAdapter(session.record.adapter) || session.technical === true) return submit(text);
    const progress = this.projects().projects[session.record.project];
    // Nie eingeschaltet: das Journal braucht dafür niemand zu lesen. Ein ausgeschalteter
    // Eintrag bleibt gespeichert, damit laufende Sessions davon erfahren.
    if (!options.enabled && !progress) return submit(text);
    const want: SessionRulesState = { version: SESSION_RULES_VERSION, rules: options.enabled, progressFile: progress?.enabled ? progress.path : null };
    if (fresh) session.rules = { last: null, reason: "new_context" };
    const before = (session.rules ??= foldSessionRules(await this.deps.replay(session.record.id)));
    const block = same(want, before.last) ? "" : sessionRulesText(want, before.last);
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

function same(a: SessionRulesState, b: SessionRulesState | null): boolean {
  return b !== null && a.version === b.version && a.rules === b.rules && a.progressFile === b.progressFile;
}
