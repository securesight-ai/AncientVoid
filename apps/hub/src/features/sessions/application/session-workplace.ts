/**
 * EPIC-P101 T101.20 — Gruppe Arbeitsplatz & Main-Sync (ADR-0146 §3.5).
 * sessions sieht Workspace über Port Workplace; Use Cases hier.
 */
import type { MainSyncApplyResult } from "@ancientvoid/contracts";

export interface SessionWorkplaceHost {
  mainSyncApply(
    sessionId: string,
    opts?: { skipFetch?: boolean; conflictStrategy?: "abort" | "favor-session" },
  ): Promise<MainSyncApplyResult>;
  workspaceService(
    sessionId: string,
    serviceId: string,
  ): { serviceId: string; state: string; port: number | null; pid: number | null } | null;
  refreshMirror(sessionId: string): Promise<void>;
}

export class SessionWorkplace {
  private readonly host: SessionWorkplaceHost;
  constructor(host: SessionWorkplaceHost) {
    this.host = host;
  }

  mainSyncApply(
    sessionId: string,
    opts: { skipFetch?: boolean; conflictStrategy?: "abort" | "favor-session" } = {},
  ): Promise<MainSyncApplyResult> {
    return this.host.mainSyncApply(sessionId, opts);
  }

  workspaceService(
    sessionId: string,
    serviceId: string,
  ): { serviceId: string; state: string; port: number | null; pid: number | null } | null {
    return this.host.workspaceService(sessionId, serviceId);
  }

  refreshMirror(sessionId: string): Promise<void> {
    return this.host.refreshMirror(sessionId);
  }
}
