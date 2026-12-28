/**
 * EPIC-P112 T112.52 — Gruppe L (Handover), ohne extends.
 */
import type { SessionRecord, Ack, EmittedEvent } from "@ancientvoid/contracts";
import {
  currentProviderFailureFromEvents,
} from "@ancientvoid/contracts";
import {
  buildHandoverPrompt,
  HANDOVER_PROMPT_MAX,
  isPromptEvent,
  type HandoverOrigin,
} from "../domain/handover.ts";
import { chainOf, createLeadState, foldLead } from "../domain/session-links.ts";
import {
  originFromPrompt,
  sessionTitle,
  type LiveSession,
  type SessionCreateOptions,
} from "../domain/session-state.ts";
import type {
  EventLog,
  GeheimnisGehalten,
  ResumableAdapter,
} from "./ports.ts";
import {
  busyRefusal,
  leadTargetRefusal,
  LeadMoveConflictError,
  LeadMoveUnavailableError,
  type HandoverLeadInput,
  type HandoverProgram,
  type LeadMoveOutcome,
  type LeadMovePort,
  type LeadReclaimOutcome,
} from "./handover-lead.ts";

export interface SessionHandoverDeps {
  live: Map<string, LiveSession>;
  store: EventLog;
  list: () => SessionRecord[];
  secretHold: (prompt: string | null | undefined) => GeheimnisGehalten | null;
  sessionOrigin: (record: SessionRecord) => Promise<string | null>;
  stop: (sessionId: string, actor?: string) => Promise<Ack>;
  create: (
    spec: unknown,
    actor?: string,
    options?: SessionCreateOptions,
  ) => Promise<SessionRecord>;
  emitEvents: (
    session: LiveSession,
    events: EmittedEvent[],
  ) => Promise<void>;
  parkFor: (
    session: LiveSession,
    reason: SessionRecord["parkReason"],
    actor?: string,
  ) => Promise<void>;
  /** ADR-0174: Checkpoint der Quelle, bevor die Arbeit weitergeht. */
  checkpoint: (sessionId: string) => Promise<Ack>;
  /** EPIC-P117 T117.13/T117.14: der fünf stufige Wechsel und die Rückholung (ADR-0155 §4); ohne Bindung wirft er laut. */
  leadMove: LeadMovePort;
  /** EPIC-P117 T117.13: wie viele Nachrichten der Session vorgemerkt sind — eine volle Warteschlange ist nicht ruhig. */
  queued: (sessionId: string) => number;
  /** EPIC-P117 T117.13: die Session-Kette der Quelle — dieselbe, über die Prompts serialisiert werden. */
  chainWork: <T>(sessionId: string, work: () => Promise<T>) => Promise<T>;
}

export class SessionHandover {
  private readonly deps: SessionHandoverDeps;
  constructor(deps: SessionHandoverDeps) {
    this.deps = deps;
  }

  async draft(sessionId: string): Promise<{
    prompt: string;
    adapter: string;
    model: string | null;
    reason: { category: string; title: string; detail: string } | null;
  }> {
    const record =
      this.deps.live.get(sessionId)?.record ??
      this.deps.list().find((r) => r.id === sessionId);
    if (!record) throw new Error("unknown session");
    const events = await this.deps.store.replay(sessionId);
    const reason = currentProviderFailureFromEvents(events);
    const origin = await this.originOf(record);
    return {
      prompt: buildHandoverPrompt(events, {
        source: record,
        adapter: record.adapter,
        model: record.model,
        ...(reason ? { reason } : {}),
        ...(origin ? { origin } : {}),
      }),
      adapter: record.adapter,
      model: record.model,
      reason,
    };
  }

  /** BUG-0416: der erste Prompt der Wurzel der Übergabekette, nicht der Übergabetext der Quelle. */
  private async originOf(record: SessionRecord): Promise<HandoverOrigin | null> {
    const all = this.deps.list();
    const seen = new Set([record.id]);
    let root = record;
    while (root.handoverFrom && !seen.has(root.handoverFrom)) {
      const up = all.find((r) => r.id === root.handoverFrom);
      if (!up) break;
      seen.add(up.id);
      root = up;
    }
    try {
      const first = (await this.deps.store.tail(root.id, 0, 20)).find(isPromptEvent);
      if (!first) return { sessionId: root.id, text: null, blobHash: null };
      const hash = first.blobRef?.startsWith("sha256:") ? first.blobRef.slice(7) : null;
      let text = (first.payload as { text?: unknown }).text;
      if (typeof text !== "string" && hash) {
        text = (JSON.parse((await this.deps.store.readBlob(root.id, hash)).toString("utf8")) as { text?: unknown }).text;
      }
      return { sessionId: root.id, text: typeof text === "string" ? text : null, blobHash: hash };
    } catch {
      return { sessionId: root.id, text: null, blobHash: null };
    }
  }

  /**
   * Starts a new session at another adapter/model with the (edited) handover text; both sides record the link.
   * EPIC-P117 T117.13: dasselbe für beide Programme — ohne `program` ist es P21, `program: "lead"` der Führungsweg.
   */
  async execute(
    sessionId: string,
    input: HandoverProgram,
    actor?: string,
    options: { allowSecrets?: boolean } = {},
  ): Promise<SessionRecord | LeadMoveOutcome | LeadReclaimOutcome | void> {
    if (input.program === "reclaim") return this.reclaimLead(sessionId, actor);
    if (input.program === "lead") return this.moveLead(sessionId, input, actor, options);
    const held = options.allowSecrets ? null : this.deps.secretHold(input.prompt);
    if (held) throw held;
    const source =
      this.deps.live.get(sessionId)?.record ??
      this.deps.list().find((r) => r.id === sessionId);
    if (!source) throw new Error("unknown session");
    if (input.prompt.length === 0 || input.prompt.length > HANDOVER_PROMPT_MAX) {
      throw new Error(`handover prompt must be 1–${HANDOVER_PROMPT_MAX} characters`);
    }
    const oldTitle = source.focus?.text ?? source.title;
    const firstLine = input.prompt.trimStart().split("\n", 1)[0]!;
    const proposed = firstLine.startsWith("Übergabe: Diese Arbeit lief bisher")
      ? null
      : sessionTitle(firstLine);
    const words = (value: string) =>
      new Set(value.toLowerCase().match(/[\p{L}\d]+/gu) ?? []);
    const previous = words(oldTitle ?? "");
    const next = [...words(proposed ?? "")];
    const changed =
      proposed &&
      next.length > 0 &&
      next.filter((word) => previous.has(word)).length / next.length < 0.5;
    await this.deps.checkpoint(sessionId);
    // ADR-0133: ein Dark-Lauf endet VOR der Übernahme — nie arbeiten beide im selben Checkout.
    const sourceLive = this.deps.live.get(sessionId);
    const ends =
      sourceLive !== undefined &&
      (await (sourceLive.adapter as ResumableAdapter).endsOnHandover?.(
        sessionId,
      )) === true;
    if (ends && sourceLive.record.status !== "stopped") {
      await this.deps.stop(sessionId, actor);
    }
    const naming: SessionCreateOptions["naming"] = {
      originIntent:
        (await this.deps.sessionOrigin(source)) ??
        originFromPrompt(source.title ?? ""),
      title: oldTitle ?? null,
      focus: changed
        ? { text: proposed!, source: "handoff", setAt: new Date().toISOString() }
        : source.focus ?? null,
      handoverFrom: source.id,
    };
    const created = await this.deps.create(
      {
        adapter: input.adapter,
        project: source.project,
        prompt: input.prompt,
        ...(input.model ? { model: input.model } : {}),
      },
      actor,
      { allowSecrets: true, naming },
    );
    const from = this.deps.live.get(sessionId);
    const to = this.deps.live.get(created.id);
    if (from) {
      await this.deps.emitEvents(from, [
        {
          type: "system",
          summary: `Übergeben an ${created.adapter}${created.model ? ` (${created.model})` : ""}`,
          payload: {
            kind: "session.handover_out",
            toSessionId: created.id,
            adapter: created.adapter,
            model: created.model,
          },
        },
      ]);
    }
    if (to) {
      await this.deps.emitEvents(to, [
        {
          type: "system",
          summary: `Übernommen von ${source.adapter}${source.model ? ` (${source.model})` : ""}`,
          payload: {
            kind: "session.handover_in",
            fromSessionId: sessionId,
            adapter: source.adapter,
            model: source.model,
          },
        },
      ]);
    }
    // 2026-11-12 (Nutzeranforderung an ADR-0039): die Quelle pausiert sauber.
    if (
      !ends &&
      from &&
      from.record.status !== "parked" &&
      from.record.status !== "stopped"
    ) {
      await this.deps.parkFor(from, "manual", actor);
    }
    return created;
  }

  private record(sessionId: string): SessionRecord {
    const record = this.deps.live.get(sessionId)?.record ?? this.deps.list().find((r) => r.id === sessionId);
    if (!record) throw new Error("unknown session");
    return record;
  }

  /**
   * EPIC-P117 T117.13 (ADR-0155 §4): der manuelle Führungswechsel, serialisiert mit Prompts in der
   * Session-Kette der Quelle — ein Prompt in Zustellung kommt ihm nicht zuvor. Die Prüfung steht in
   * der Kette unmittelbar vor dem Port: was abgelehnt wird, erreicht ihn nie und lässt die Quelle
   * unberührt — sie wird für die Übergabe nie gestoppt.
   * EPIC-P117 T117.14: der Wechsel meldet seinen Ausgang; ein zweiter an derselben Quelle läuft nie nebenher (409, ohne die Kette abzuwarten).
   */
  private async moveLead(
    sessionId: string,
    input: HandoverLeadInput,
    actor: string | undefined,
    options: { allowSecrets?: boolean },
  ): Promise<void | LeadMoveOutcome> {
    const held = options.allowSecrets ? null : this.deps.secretHold(input.prompt);
    if (held) throw held;
    this.record(sessionId);
    if (this.deps.leadMove.isMoving?.(sessionId)) throw new LeadMoveConflictError("Übergabe läuft bereits — diese Quelle wechselt gerade ihre Führung.");
    if (input.prompt.length === 0 || input.prompt.length > HANDOVER_PROMPT_MAX) {
      throw new Error(`handover prompt must be 1–${HANDOVER_PROMPT_MAX} characters`);
    }
    return this.deps.chainWork(sessionId, async () => {
      if (input.target.kind === "existing") await this.refuseReturnTarget(sessionId, input.target.sessionId);
      // Die Quelle steht unmittelbar vor dem Port: vor dem Aufruf darf nichts mehr dazwischenkommen.
      const busy = busyRefusal("Die Quelle", this.record(sessionId).status, this.deps.queued(sessionId));
      if (busy) throw new Error(`Übergabe abgelehnt: ${busy}`);
      return this.deps.leadMove.moveLead(
        sessionId,
        { requestId: input.requestId, target: input.target, prompt: input.prompt },
        actor,
      );
    });
  }

  /** EPIC-P117 T117.14: `lead: "reclaim"` — die Quelle holt die Führung zurück (ADR-0155, Crashfälle „Führung“); ohne Bindung wirft der Port laut. */
  private async reclaimLead(sessionId: string, actor: string | undefined): Promise<LeadReclaimOutcome> {
    this.record(sessionId);
    const reclaim = this.deps.leadMove.reclaim;
    if (!reclaim) throw new LeadMoveUnavailableError();
    return this.deps.chainWork(sessionId, () => reclaim(sessionId, actor));
  }

  /**
   * ADR-0155 §4 „Ziel“: Rückkehr nur in eine verknüpfte, ruhige, nicht archivierte Session der Kette,
   * die nicht selbst führt.
   */
  private async refuseReturnTarget(sourceId: string, targetId: string): Promise<void> {
    const refusal = (reason: string) => new Error(`Rückkehr abgelehnt: Session ${targetId} ${reason}.`);
    const all = this.deps.list();
    const target = all.find((r) => r.id === targetId);
    if (!target) throw refusal("ist unbekannt");
    if (targetId === sourceId) throw refusal("ist die Quelle selbst — die Rückkehr geht in eine andere Session");
    if (!chainOf(sourceId, all).has(targetId)) throw refusal("ist nicht mit dieser Session verknüpft");
    // Ein nie gestartetes Ziel wird archiviert (ADR-0155 §4, Crashfall Schritt 2–5) und kann nicht arbeiten.
    if (target.archived) throw refusal("ist archiviert — zuerst aus dem Archiv holen");
    const busy = busyRefusal(`Session ${targetId}`, target.status, this.deps.queued(targetId));
    if (busy) throw new Error(`Rückkehr abgelehnt: ${busy}.`);
    const lead = leadTargetRefusal(foldLead(createLeadState(), await this.deps.store.replay(targetId)));
    if (lead) throw refusal(lead);
  }
}
