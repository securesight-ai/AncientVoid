/**
 * EPIC-P101 T101.20 — Gruppe Wiederherstellung & Betrieb (ADR-0146 §3.5).
 * K7-kritisch — zuletzt; Host hält recoverAll/shutdown/heartbeat-Impl.
 */
export interface RecoverSessionsHost {
  recoverAll(): Promise<{ recovered: number; failed: number; reaped: string[]; uncontrolled: number; pending: number }>;
  shutdown(options?: { keepWorkers?: boolean }): Promise<void>;
  runHeartbeat(): Promise<void>;
}

export class RecoverSessions {
  private readonly host: RecoverSessionsHost;
  constructor(host: RecoverSessionsHost) {
    this.host = host;
  }
  execute(): Promise<{ recovered: number; failed: number; reaped: string[]; uncontrolled: number; pending: number }> {
    return this.host.recoverAll();
  }
}

export class ShutdownSessions {
  private readonly host: RecoverSessionsHost;
  constructor(host: RecoverSessionsHost) {
    this.host = host;
  }
  execute(options: { keepWorkers?: boolean } = {}): Promise<void> {
    return this.host.shutdown(options);
  }
}

export class Heartbeat {
  private readonly host: RecoverSessionsHost;
  constructor(host: RecoverSessionsHost) {
    this.host = host;
  }
  execute(): Promise<void> {
    return this.host.runHeartbeat();
  }
}

export class SessionRecoveryOps {
  readonly recover: RecoverSessions;
  readonly shutdown: ShutdownSessions;
  readonly heartbeat: Heartbeat;
  constructor(host: RecoverSessionsHost) {
    this.recover = new RecoverSessions(host);
    this.shutdown = new ShutdownSessions(host);
    this.heartbeat = new Heartbeat(host);
  }
}
