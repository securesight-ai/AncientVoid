/**
 * EPIC-P117 T117.14 — der fünf stufige Führungswechsel (ADR-0155 §4), ausgeführt in der Session-Kette
 * der Quelle (die Übergabe aus T117.13 ruft ihn dort). Jeder Schritt wird erst dauerhaft, dann wirkt
 * er; zwischen den Schritten läuft nichts nebenher. I/O nur über die Ports (application-ohne-io).
 */
import type { Ack, NormalizedEvent, SessionRecord, SessionSpec, SteerInput } from "@ancientvoid/contracts";
import { LeadMovingEvent } from "@ancientvoid/contracts";
import { chainOf, createLeadStand, foldLeadStand, type LeadStand } from "../domain/session-links.ts";
import type { LiveSession, SessionCreateOptions, SteerMeta } from "../domain/session-state.ts";
import type { EventLog } from "./ports.ts";
import { leadRefusal } from "./lead-guard.ts";
import { STEER_TIMEOUT_DETAIL } from "./session-lifecycle-shared.ts";
import {
  busyRefusal,
  LeadMoveConflictError,
  LeadMoveFailedError,
  type LeadMoveOutcome,
  type LeadMoveRequest,
  type LeadReclaimOutcome,
} from "./handover-lead.ts";

/** Die dauerhaften Schritte des Wechsels — `launching` meldet den Start am Ziel an, `launched` ist sein gemeldeter Erfolg. */
export type LeadMoveStep = "moving" | "target" | "disarmed" | "booked" | "launching" | "launched" | "arrived";
type Phase = "before" | "after";
interface Note {
  (step: LeadMoveStep, phase: Phase, to: string | null): Promise<void>;
}

/** Was der Fehlschlag über das Ziel weiß: neu angelegt, schon als Start angemeldet. */
interface TargetState {
  id: string;
  fresh: boolean;
  marked: boolean;
}

const RUNNING: ReadonlySet<SessionRecord["status"]> = new Set(["starting", "working", "waiting_approval", "stopping"]);
const reasonOf = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 300);

/** SHA-256 (hex) über den Inhalt des Auftrags — gleiche Auftrags-ID mit anderem Inhalt ist Konflikt (ADR-0155 §1). */
async function contentHash(sourceId: string, request: LeadMoveRequest): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify({ sourceId, target: request.target, prompt: request.prompt }));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function startSpec(record: SessionRecord, prompt: string): SessionSpec {
  return {
    adapter: record.adapter,
    project: record.project,
    prompt,
    ...(record.model ? { model: record.model } : {}),
    ...(record.permissionMode || record.effort
      ? { args: { ...(record.permissionMode ? { permissionMode: record.permissionMode } : {}), ...(record.effort ? { effort: record.effort } : {}) } }
      : {}),
  };
}

export interface LeadMoveDeps {
  live: Map<string, LiveSession>;
  store: EventLog;
  list: () => SessionRecord[];
  get: (sessionId: string) => SessionRecord | undefined;
  queued: (sessionId: string) => number;
  /** Journal-Eintrag an einer Session — mit oder ohne laufenden Prozess; wirft bei unbekannter Session. */
  journal: (sessionId: string, kind: string, payload: Record<string, unknown>) => Promise<void>;
  create: (spec: unknown, actor?: string, options?: SessionCreateOptions) => Promise<SessionRecord>;
  stop: (sessionId: string, actor?: string) => Promise<Ack>;
  archive: (sessionId: string, archived: boolean, actor?: string) => Promise<SessionRecord>;
  emitPrompt: (session: LiveSession, text: string, actor?: string) => Promise<void>;
  /** Schritt 5 eines neuen Ziels: Start mit Übergabetext, Ausgang gemeldet. */
  launchAdapter: (session: LiveSession, startSpec: SessionSpec, options?: { leadLaunch?: string }) => Promise<Ack>;
  /** Schritt 5 der Rückkehr: der normale Prompt-Weg des Ziels, der Auftrag ist die Vollmacht (`SteerMeta.leadLaunch`). */
  steerNow: (sessionId: string, input: SteerInput, actor?: string, meta?: SteerMeta) => Promise<Ack>;
  chainWork: <T>(sessionId: string, work: () => Promise<T>) => Promise<T>;
  claimDirectCheckout: (session: LiveSession) => string | null;
  gateWorkspace: (session: LiveSession, baseSha: string, startSpec: SessionSpec, actor?: string) => Promise<boolean>;
  /** Den Ausgleich nach einem Absturz für eine Quelle nachholen (`lead-recover.ts`). */
  settle: (sourceId: string) => Promise<void>;
  /** Beobachtung der dauerhaften Schritte, vor und nach jedem — Tests unterbrechen hier den Hub. */
  steps?: (step: LeadMoveStep, phase: Phase, move: { requestId: string; from: string; to: string | null }) => Promise<void> | void;
}

export class LeadMove {
  private readonly deps: LeadMoveDeps;
  /** Die Wechsel dieses Hublaufs: Quelle → Ziel (null, bis das Ziel steht). Ein `moving` außerhalb dieser Menge ist ein Rest nach Absturz. */
  private readonly running = new Map<string, string | null>();

  constructor(deps: LeadMoveDeps) {
    this.deps = deps;
  }

  /** An dieser Session wirkt gerade ein Wechsel dieses Hublaufs — als Quelle oder als Ziel. */
  isMoving(sessionId: string): boolean {
    return this.running.has(sessionId) || [...this.running.values()].includes(sessionId);
  }

  /**
   * Die fünf Schritte aus ADR-0155 §4. Laut: ein Konflikt (409), ein sicherer Fehlschlag (die Quelle ist
   * wieder frei) oder der Ausgang; ein Wurf ohne dieser Klassen lässt beide gesperrt zurück (unklar).
   */
  async moveLead(sourceId: string, request: LeadMoveRequest, actor?: string): Promise<LeadMoveOutcome> {
    if (this.running.has(sourceId)) throw new LeadMoveConflictError("Übergabe läuft bereits — diese Quelle wechselt gerade ihre Führung.");
    this.running.set(sourceId, null);
    try {
      return await this.run(sourceId, request, actor);
    } finally {
      this.running.delete(sourceId);
    }
  }

  private async run(sourceId: string, request: LeadMoveRequest, actor: string | undefined): Promise<LeadMoveOutcome> {
    const source = this.deps.get(sourceId);
    if (!source) throw new Error("unknown session");
    if ((await this.stand(sourceId)).state === "moving") {
      // Angemeldet, aber in diesem Lauf läuft kein Wechsel: ein Rest nach Absturz — erst ausgleichen, dann entscheiden.
      await this.deps.settle(sourceId);
    }
    const events = await this.deps.store.replay(sourceId);
    const stand = foldLeadStand(createLeadStand(), events);
    const known = await this.known(sourceId, request, events);
    if (known) return known;
    const refusal = leadRefusal(stand);
    if (refusal) throw new LeadMoveConflictError(`Übergabe abgelehnt: ${refusal}`);
    const busy = busyRefusal("Die Quelle", source.status, this.deps.queued(sourceId));
    if (busy) throw new Error(`Übergabe abgelehnt: ${busy}`);

    const hash = await contentHash(sourceId, request);
    const note: Note = async (step, phase, to) => this.deps.steps?.(step, phase, { requestId: request.requestId, from: sourceId, to });
    const target: TargetState = { id: "", fresh: request.target.kind === "new", marked: false };

    // 1 Vorbereiten: Prüfungen sind vorbei, der Wechsel steht im Journal — ab hier nimmt die Quelle nichts mehr an.
    await note("moving", "before", null);
    await this.deps.journal(sourceId, "session.lead_moving", { requestId: request.requestId, target: request.target, contentHash: hash });
    await note("moving", "after", null);

    // 2 Ziel ohne Ausführung vorbereiten: `new` legt nur den Record an, `existing` legt nichts an.
    await note("target", "before", request.target.kind === "existing" ? request.target.sessionId : null);
    if (request.target.kind === "new") {
      const before = new Set(this.deps.list().filter((record) => record.handoverFrom === sourceId).map((record) => record.id));
      try {
        target.id = (await this.deps.create(
          {
            adapter: request.target.adapter,
            project: source.project,
            ...(request.target.model ? { model: request.target.model } : {}),
            // Arbeitsort wie die Quelle — die ungesicherte Arbeit dort ist genau das, was übergeht.
            workspaceMode: source.workspaceMode,
            confirmDirty: true,
          },
          actor,
          {
            allowSecrets: true,
            lead: { requestId: request.requestId },
            naming: { originIntent: source.originIntent, focus: source.focus, title: source.title, handoverFrom: sourceId },
          },
        )).id;
      } catch (err) {
        await this.discard(sourceId, before);
        throw await this.fail(sourceId, request, `Ziel nicht vorbereitet: ${reasonOf(err)}`, null);
      }
    } else target.id = request.target.sessionId;
    this.running.set(sourceId, target.id);
    await note("target", "after", target.id);

    // 3 Quelle entschärfen: der normale Stopp-Weg — gibt die Sperre des Ordners frei, bleibt fortsetzbar.
    await note("disarmed", "before", target.id);
    const live = this.deps.live.get(sourceId);
    if (live && live.record.status !== "stopped" && live.record.status !== "stopping") {
      try {
        const stopped = await this.deps.stop(sourceId, actor);
        if (!stopped.ok) throw new Error(stopped.detail ?? "Session nicht live");
      } catch (err) {
        throw await this.fail(sourceId, request, `Quelle nicht gestoppt: ${reasonOf(err)}`, target);
      }
    }
    await note("disarmed", "after", target.id);

    // 4 Verbuchen: die Führung liegt jetzt beim Ziel.
    await note("booked", "before", target.id);
    await this.deps.journal(sourceId, "session.lead_moved", { requestId: request.requestId, to: target.id });
    await note("booked", "after", target.id);

    // 5 Starten, dann die Ankunft — in der Kette des Ziels: ein Prompt, der dort nebenher ankommt, reiht sich hinter die Ankunft.
    const session = this.deps.live.get(target.id);
    const ack = session
      ? await this.deps.chainWork(target.id, () => this.launch(sourceId, request, actor, session, target.fresh, target, note))
      : { ok: false, detail: `Ziel ${target.id} ist nicht öffbar — Adapter registriert?` };
    if (ack.ok) return { requestId: request.requestId, from: sourceId, target: request.target, to: target.id, state: "arrived" };
    if (ack.detail === STEER_TIMEOUT_DETAIL) {
      // Der Start kann noch landen: weder frei geben noch archivieren — beide bleiben gesperrt, der Mensch entscheidet.
      await this.deps.journal(sourceId, "session.recovery_blocked", { requestId: request.requestId, detail: "Status unklar: der Start des Ziels hat sich nicht gemeldet — Quelle und Ziel sind gesperrt. Ziel stoppen und lead: \"reclaim\" an der Quelle, oder am Ziel weitermachen." });
      throw new LeadMoveConflictError("Status unklar: der Start des Ziels hat sich nicht gemeldet — Quelle und Ziel sind gesperrt, bis der Mensch entscheidet.");
    }
    throw await this.fail(sourceId, request, `Ziel nicht gestartet: ${ack.detail ?? "unbekannt"}`, target);
  }

  /** Schritt 5 in der Kette des Ziels: den Start erst anmelden (dauerhaft), dann starten, erst nach gemeldetem Erfolg die Ankunft verbuchen. */
  private async launch(sourceId: string, request: LeadMoveRequest, actor: string | undefined, target: LiveSession, fresh: boolean, state: TargetState, note: Note): Promise<Ack> {
    const targetId = target.record.id;
    await note("launching", "before", targetId);
    if (fresh) {
      const spec = startSpec(target.record, request.prompt);
      // EPIC-P29: ein isolierter Ziel-Worktree bekommt seinen erklärten Arbeitsraum vor dem Agenten — wie jeder Start.
      if (target.worktreeIsolated && target.record.worktreeSha && !(await this.deps.gateWorkspace(target, target.record.worktreeSha, spec, actor))) {
        return { ok: false, detail: "Workspace des Ziels ist nicht bereit — Freigabe oder Setup, siehe Verlauf des Ziels" };
      }
      // Die Sperre des Ordners holt sich das Ziel erst jetzt: in Schritt 2 hielt sie noch die Quelle.
      const occupied = this.deps.claimDirectCheckout(target);
      if (occupied) return { ok: false, detail: occupied };
    }
    await this.deps.journal(targetId, "session.lead_moving", { requestId: request.requestId, target: request.target });
    state.marked = true;
    await note("launching", "after", targetId);
    await note("launched", "before", targetId);
    const ack = fresh
      ? await this.deps.emitPrompt(target, request.prompt, actor).then(() => this.deps.launchAdapter(target, startSpec(target.record, request.prompt), { leadLaunch: request.requestId }))
      : await this.deps.steerNow(targetId, { kind: "prompt", text: request.prompt }, actor, { leadLaunch: request.requestId });
    await note("launched", "after", targetId);
    if (!ack.ok) return ack;
    await note("arrived", "before", targetId);
    await this.deps.journal(targetId, "session.lead_arrived", { requestId: request.requestId, from: sourceId });
    await note("arrived", "after", targetId);
    return ack;
  }

  /** Sicherer Fehlschlag (ADR-0155 §4, Schritt 2 oder 5): die Quelle ist wieder frei; ein nie gestartetes neues Ziel wird archiviert. */
  private async fail(sourceId: string, request: LeadMoveRequest, reason: string, target: TargetState | null): Promise<LeadMoveFailedError> {
    await this.deps.journal(sourceId, "session.lead_move_failed", { requestId: request.requestId, reason });
    if (target?.fresh) await this.deps.archive(target.id, true, "lead-move");
    // Eine Rückkehr kehrt in „abgegeben“ zurück — sonst bliebe sie als Start-Ziel für immer gesperrt.
    else if (target?.marked) await this.deps.journal(target.id, "session.lead_moved", { requestId: request.requestId, to: sourceId });
    return new LeadMoveFailedError(`Übergabe gescheitert: ${reason} — die Quelle nimmt wieder Prompts an.`, reason);
  }

  /** Was ein gescheitertes Anlegen hinterlassen hat: neue Kinder der Quelle sind nie gestartet — archivieren, nicht stehen lassen. */
  private async discard(sourceId: string, before: ReadonlySet<string>): Promise<void> {
    for (const record of this.deps.list().filter((item) => item.handoverFrom === sourceId && !before.has(item.id))) {
      await this.deps.archive(record.id, true, "lead-move");
    }
  }

  /** Gleiche Auftrags-ID, gleicher Inhalt: der bekannte Stand. Anderer Inhalt: Konflikt (ADR-0155 §1). */
  private async known(sourceId: string, request: LeadMoveRequest, events: readonly NormalizedEvent[]): Promise<LeadMoveOutcome | null> {
    const moves = events
      .filter((event) => event.payload.kind === "session.lead_moving")
      .map((event) => LeadMovingEvent.safeParse(event.payload))
      .filter((move) => move.success && move.data.requestId === request.requestId);
    if (moves.length === 0) return null;
    const hash = await contentHash(sourceId, request);
    if (moves.some((move) => !move.success || move.data.contentHash !== hash)) {
      throw new LeadMoveConflictError(`Konflikt: die Auftrags-ID ${request.requestId} wurde bereits mit anderem Inhalt verwendet — eine neue Übergabe braucht eine neue Auftrags-ID.`);
    }
    const last = events.findLast((event) => (event.payload.kind === "session.lead_moved" || event.payload.kind === "session.lead_move_failed") && event.payload.requestId === request.requestId);
    if (!last) return null; // angemeldet, weder verbucht noch gescheitert — die Zustandsprüfung entscheidet
    if (last.payload.kind === "session.lead_move_failed") {
      const reason = String(last.payload.reason);
      throw new LeadMoveFailedError(`Diese Übergabe ist bereits gescheitert (${reason}) — ein neuer Versuch braucht eine neue Auftrags-ID.`, reason);
    }
    const to = String(last.payload.to);
    if (this.deps.get(to) !== undefined && (await this.stand(to)).state === "leading") {
      return { requestId: request.requestId, from: sourceId, target: request.target, to, state: "arrived" };
    }
    throw new LeadMoveConflictError(`Status unklar: die Übergabe ${request.requestId} ist verbucht, aber Session ${to} führt nicht — lead: "reclaim" an dieser Session holt die Führung zurück.`);
  }

  /**
   * EPIC-P117 T117.14: die Quelle holt die Führung zurück — nur, wenn keine Session der Kette führt und
   * keine arbeitet (ADR-0155, Crashfälle). Läuft in der Kette der Quelle (die Übergabe reicht ihn dort hinein).
   */
  async reclaim(sourceId: string): Promise<LeadReclaimOutcome> {
    if (this.isMoving(sourceId)) throw new LeadMoveConflictError("Übergabe läuft bereits — die Führung kann jetzt nicht zurückgeholt werden.");
    const source = this.deps.get(sourceId);
    if (!source) throw new Error("unknown session");
    const events = await this.deps.store.replay(sourceId);
    const stand = foldLeadStand(createLeadStand(), events);
    if (stand.unreadable > 0) throw new LeadMoveConflictError("Die Führung dieser Session ist unlesbar — Rückholung abgelehnt, bis der Stand geklärt ist.");
    if (stand.state !== "moved" || stand.movedTo === null) throw new LeadMoveConflictError("Diese Session hat die Führung nicht abgegeben — es gibt nichts zurückzuholen.");
    if (source.archived) throw new LeadMoveConflictError("Diese Session ist archiviert — zuerst aus dem Archiv holen.");
    const requestId = String(events.findLast((event) => event.payload.kind === "session.lead_moved")?.payload.requestId);
    const all = this.deps.list();
    const chain = all.filter((record) => chainOf(sourceId, all).has(record.id));
    const stands = new Map(await Promise.all(chain.map(async (record) => [record.id, await this.stand(record.id)] as const)));
    const leader = chain.find((record) => stands.get(record.id)!.state === "leading");
    if (leader) throw new LeadMoveConflictError(`Session ${leader.id} führt bereits — die Führung liegt dort.`);
    const busy = chain.find((record) => RUNNING.has(record.status));
    if (busy) throw new LeadMoveConflictError(`Session ${busy.id} arbeitet noch (Status ${busy.status}) — zuerst stoppen, dann die Führung zurückholen.`);
    for (const record of chain) {
      // Ein Ziel, das auf einen Wechsel wartet, der nie ankommt, steht jetzt hinter der Quelle.
      const state = stands.get(record.id)!.state;
      if (record.id !== sourceId && (state === "locked" || state === "moving")) {
        await this.deps.journal(record.id, "session.lead_moved", { requestId, to: sourceId });
      }
    }
    await this.deps.journal(sourceId, "session.lead_reclaimed", { requestId });
    return { from: sourceId, requestId, state: "reclaimed" };
  }

  /** Den Führungstand einer Session lesen — vom Laufzeitobjekt, wenn es ihn schon trägt, sonst aus dem Journal. */
  private async stand(sessionId: string): Promise<LeadStand> {
    return this.deps.live.get(sessionId)?.lead ?? foldLeadStand(createLeadStand(), await this.deps.store.replay(sessionId));
  }
}
