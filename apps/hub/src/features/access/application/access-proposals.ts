import type { AccessBrokerRule, AccessNeed, AccessProposal, AccessProposalCard, AccessProposalInput, AccessProposalRecord } from "@ancientvoid/contracts";
import { cardOf, cardSummary, proposalFromInput, proposalFromNeed, resultOf, resultSummary } from "../domain/proposal.ts";
import type { AccessProposalStore, AccessSessionEvent } from "./ports.ts";

/** What `av-zugang check NAME` found: `ok` null when the rule has nothing to probe. */
export interface AccessProbe {
  ok: boolean | null;
  detail: string;
}

export interface AccessProposalsOptions {
  store: AccessProposalStore;
  /** Only with an entry origin that answers is there a way for the person without a terminal (AC-P124-5). */
  entryReady(): boolean;
  probe(name: string): Promise<AccessProbe>;
  /** Kennung eines neuen Vorschlags; die Composition bindet sie (application ohne I/O-Module). */
  id(): string;
  now?(): Date;
  log?(message: string): void;
}

/** A card (the proposal is new), the record that is open already (reported again), or nothing. */
export type ProposalOutcome = { card: AccessProposalCard } | { record: AccessProposalRecord } | null;

export interface AccessProposalSink {
  tell(sessionId: string, event: AccessSessionEvent): Promise<void>;
}

/**
 * EPIC-P124 T124.4 (ADR-0166): proposals for a new API access. One per name and target — a second
 * report counts up and makes no second card (AC-P124-9). The state lives in the store and survives a
 * restart (AC-P124-6). What a proposal never holds: a value.
 */
export class AccessProposals {
  private readonly options: AccessProposalsOptions;
  private sink: AccessProposalSink | null = null;
  /** Heard before the sessions kernel bound the sink: told then, in order. */
  private waiting: { sessionIds: readonly string[]; payload: Record<string, unknown>; summary: string }[] = [];
  private telling: Promise<void> = Promise.resolve();
  private reconciling: Promise<void> | null = null;

  constructor(options: AccessProposalsOptions) {
    this.options = options;
  }

  /** The sessions kernel binds how a session hears of a proposal; until then the state waits in the store. */
  bind(sink: AccessProposalSink): void {
    this.sink = sink;
    for (const event of this.waiting.splice(0)) void this.tell(event.sessionIds, event.payload, event.summary);
  }

  /**
   * Synchronous, from the event stream of a session (`AccessNotices`): a new card lands in the same
   * turn as the failed call. The first report makes the card; the next ones count up.
   */
  cardFor(sessionId: string, need: AccessNeed): ProposalOutcome {
    if (!this.options.entryReady() || need.access !== "api" || need.target === undefined || need.path === undefined) return null;
    let proposal: AccessProposal;
    try {
      proposal = proposalFromNeed(need, this.at());
    } catch (err) {
      // A need the shape of a proposal does not hold stays with the old notice.
      this.options.log?.(`access proposal not formed: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
    const { record, created } = this.open(proposal, sessionId);
    if (created) return { card: cardOf(record) };
    return record.state === "open" ? { record } : null;
  }

  /** `hubctl zugang vorschlagen`: an agent's proposal for its session. */
  async propose(sessionId: string, input: AccessProposalInput): Promise<{ created: boolean; record: AccessProposalRecord }> {
    const { record, created } = this.open(proposalFromInput(input, this.at()), sessionId);
    if (created) await this.tell(record.sessions, cardOf(record), cardSummary(record));
    return { created, record };
  }

  /** The person said no. Only an open proposal can be rejected; nothing is ever deleted. */
  async reject(id: string): Promise<AccessProposalRecord | undefined> {
    const record = this.options.store.get(id);
    if (!record || record.state !== "open") return undefined;
    const rejected: AccessProposalRecord = { ...record, state: "rejected", probe: null, updatedAt: this.now().toISOString() };
    this.options.store.save(rejected);
    await this.tell(rejected.sessions, resultOf(rejected), resultSummary(rejected));
    return rejected;
  }

  /**
   * After every answer of the broker: an open proposal whose rule is in force is stored. The probe
   * runs once, here — its result is what ends the card (rule 8).
   */
  reconcile(rules: readonly AccessBrokerRule[]): Promise<void> {
    this.reconciling ??= this.once(rules).finally(() => (this.reconciling = null));
    return this.reconciling;
  }

  /** Whether the person has a way without a terminal; without it the routes and cards stay with the editor. */
  entryReady(): boolean {
    return this.options.entryReady();
  }

  list(): AccessProposalRecord[] {
    return this.options.store.list();
  }

  private async once(rules: readonly AccessBrokerRule[]): Promise<void> {
    const inForce = new Set(rules.filter((rule) => rule.kind === "http" && rule.ready).map((rule) => rule.name));
    for (const record of this.options.store.list()) {
      if (record.state !== "open" || !inForce.has(record.name)) continue;
      const stored: AccessProposalRecord = { ...record, state: "stored", probe: await this.options.probe(record.name), updatedAt: this.now().toISOString() };
      this.options.store.save(stored);
      await this.tell(stored.sessions, resultOf(stored), resultSummary(stored));
    }
  }

  private open(proposal: AccessProposal, sessionId: string): { record: AccessProposalRecord; created: boolean } {
    const { store } = this.options;
    const updatedAt = this.now().toISOString();
    const existing = store.byNameTarget(proposal.name, proposal.target);
    if (existing) {
      if (existing.state !== "open") return { record: existing, created: false };
      const counted: AccessProposalRecord = {
        ...existing,
        repeats: existing.repeats + 1,
        updatedAt,
        sessions: existing.sessions.includes(sessionId) ? existing.sessions : [...existing.sessions, sessionId],
      };
      store.save(counted);
      return { record: counted, created: false };
    }
    const record: AccessProposalRecord = { ...proposal, state: "open", repeats: 1, updatedAt, detail: null, sessions: [sessionId], probe: null };
    const created = store.create(record) ?? store.byNameTarget(proposal.name, proposal.target);
    if (!created) throw new Error("access proposal was not stored");
    return { record: created, created: created.id === record.id };
  }

  /** One after the other, so a session hears the card before the result of the same proposal. */
  private tell(sessionIds: readonly string[], payload: Record<string, unknown>, summary: string): Promise<void> {
    const sink = this.sink;
    if (!sink) {
      this.waiting.push({ sessionIds, payload, summary });
      return Promise.resolve();
    }
    this.telling = this.telling.then(async () => {
      for (const sessionId of sessionIds) {
        try {
          await sink.tell(sessionId, { type: "system", summary, payload });
        } catch (err) {
          // The state is stored; the session reads it from `GET /api/access/proposals`.
          this.options.log?.(`access proposal ${String(payload.kind)} not told to ${sessionId.slice(0, 8)}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    });
    return this.telling;
  }

  private at(): { id: string; createdAt: string } {
    return { id: this.options.id(), createdAt: this.now().toISOString() };
  }

  private now(): Date {
    return this.options.now?.() ?? new Date();
  }
}
