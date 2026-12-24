/**
 * EPIC-P101 T101.20 — Gruppe Lebenszyklus (ADR-0146 §3.5).
 * Start/Resume/Repair/Park/Stop/Delete/Archive/UpdateMeta als Use Cases;
 * schwere Pfade laufen über den Host (Strangler, bis die Vererbungskette fällt).
 */
import type { Ack, SessionRecord } from "@ancientvoid/contracts";
import type { SessionCreateOptions } from "../domain/session-state.ts";

export interface SessionLifecycleHost {
  create(spec: unknown, actor?: string, options?: SessionCreateOptions): Promise<SessionRecord>;
  delete(sessionId: string, actor?: string): Promise<Ack>;
  archive(sessionId: string, archived: boolean, actor?: string): Promise<SessionRecord>;
  setArchived(sessionId: string, archived: boolean): SessionRecord;
  setDone(sessionId: string, done: boolean, actor?: string): Promise<SessionRecord>;
  noteDoneAttempt(sessionId: string, actor: string): Promise<void>;
  setMeta(sessionId: string, meta: { title?: string | null; pinned?: boolean }): Promise<SessionRecord>;
  setAutoResumeOnLimit(sessionId: string, on: boolean, actor?: string): Promise<SessionRecord>;
  resume(sessionId: string, actor?: string, release?: boolean): Promise<Ack>;
  repair(sessionId: string, actor?: string): Promise<Ack>;
  park(sessionId: string, actor?: string): Promise<Ack>;
  stop(sessionId: string, actor?: string): Promise<Ack>;
}

export class StartSession {
  private readonly host: SessionLifecycleHost;
  constructor(host: SessionLifecycleHost) {
    this.host = host;
  }
  execute(spec: unknown, actor?: string, options?: SessionCreateOptions): Promise<SessionRecord> {
    return this.host.create(spec, actor, options);
  }
}

export class ResumeSession {
  private readonly host: SessionLifecycleHost;
  constructor(host: SessionLifecycleHost) {
    this.host = host;
  }
  execute(sessionId: string, actor?: string, release?: boolean): Promise<Ack> {
    return this.host.resume(sessionId, actor, release);
  }
}

export class RepairSession {
  private readonly host: SessionLifecycleHost;
  constructor(host: SessionLifecycleHost) {
    this.host = host;
  }
  execute(sessionId: string, actor?: string): Promise<Ack> {
    return this.host.repair(sessionId, actor);
  }
}

export class ParkSession {
  private readonly host: SessionLifecycleHost;
  constructor(host: SessionLifecycleHost) {
    this.host = host;
  }
  execute(sessionId: string, actor?: string): Promise<Ack> {
    return this.host.park(sessionId, actor);
  }
}

export class StopSession {
  private readonly host: SessionLifecycleHost;
  constructor(host: SessionLifecycleHost) {
    this.host = host;
  }
  execute(sessionId: string, actor?: string): Promise<Ack> {
    return this.host.stop(sessionId, actor);
  }
}

export class DeleteSession {
  private readonly host: SessionLifecycleHost;
  constructor(host: SessionLifecycleHost) {
    this.host = host;
  }
  execute(sessionId: string, actor?: string): Promise<Ack> {
    return this.host.delete(sessionId, actor);
  }
}

export class ArchiveSession {
  private readonly host: SessionLifecycleHost;
  constructor(host: SessionLifecycleHost) {
    this.host = host;
  }
  execute(sessionId: string, archived: boolean, actor?: string): Promise<SessionRecord> {
    return this.host.archive(sessionId, archived, actor);
  }
  setArchived(sessionId: string, archived: boolean): SessionRecord {
    return this.host.setArchived(sessionId, archived);
  }
  setDone(sessionId: string, done: boolean, actor?: string): Promise<SessionRecord> {
    return this.host.setDone(sessionId, done, actor);
  }
  noteDoneAttempt(sessionId: string, actor: string): Promise<void> {
    return this.host.noteDoneAttempt(sessionId, actor);
  }
}

export class UpdateSessionMeta {
  private readonly host: SessionLifecycleHost;
  constructor(host: SessionLifecycleHost) {
    this.host = host;
  }
  setMeta(sessionId: string, meta: { title?: string | null; pinned?: boolean }): Promise<SessionRecord> {
    return this.host.setMeta(sessionId, meta);
  }
  setAutoResumeOnLimit(sessionId: string, on: boolean, actor?: string): Promise<SessionRecord> {
    return this.host.setAutoResumeOnLimit(sessionId, on, actor);
  }
}

/** Bundles the lifecycle use cases for the SessionManager facade. */
export class SessionLifecycle {
  readonly start: StartSession;
  readonly resume: ResumeSession;
  readonly repair: RepairSession;
  readonly park: ParkSession;
  readonly stop: StopSession;
  readonly delete: DeleteSession;
  readonly archive: ArchiveSession;
  readonly meta: UpdateSessionMeta;

  constructor(host: SessionLifecycleHost) {
    this.start = new StartSession(host);
    this.resume = new ResumeSession(host);
    this.repair = new RepairSession(host);
    this.park = new ParkSession(host);
    this.stop = new StopSession(host);
    this.delete = new DeleteSession(host);
    this.archive = new ArchiveSession(host);
    this.meta = new UpdateSessionMeta(host);
  }
}
