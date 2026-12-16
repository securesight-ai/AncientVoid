/**
 * EPIC-P112 T112.52 — Gruppe H (Heartbeat), ohne extends.
 */
import type { HubLogger, SessionStatus } from "@ancientvoid/contracts";
import { isLoopAdapter } from "@ancientvoid/contracts";
import {
  type LiveSession,
  VALID_TRANSITIONS,
} from "../domain/session-state.ts";
import type { SessionActivities } from "./session-activity.ts";
import type { SessionInterruption } from "./session-interruption.ts";
import type { SessionRecovery } from "./session-recovery.ts";

export interface SessionHeartbeatDeps {
  live: Map<string, LiveSession>;
  activityTracker: SessionActivities;
  autoResumeInterrupted: boolean;
  recovery: SessionRecovery;
  interruption: SessionInterruption;
  logger: HubLogger;
  isShuttingDown: () => boolean;
  isHeartbeatRunning: () => boolean;
  setHeartbeatRunning: (value: boolean) => void;
  setStatus: (session: LiveSession, status: SessionStatus) => Promise<void>;
  emitSystem: (
    session: LiveSession,
    kind: string,
    payload: Record<string, unknown>,
  ) => Promise<void>;
}

export class SessionHeartbeat {
  private readonly deps: SessionHeartbeatDeps;
  constructor(deps: SessionHeartbeatDeps) {
    this.deps = deps;
  }

  async run(): Promise<void> {
    if (this.deps.isShuttingDown() || this.deps.isHeartbeatRunning()) return; // don't overlap a slow previous tick
    this.deps.setHeartbeatRunning(true);
    try {
      for (const session of this.deps.live.values()) {
        if (["stopped", "stopping", "parked"].includes(session.record.status))
          continue;
        await this.deps.activityTracker.expire(session);
        if (session.record.status === "interrupted") {
          // ADR-0076 Nachtrag: auch die Limit-Option einer Session hält die
          // Wiederaufnahme-Prüfung am Laufen (Fenster läuft → still warten).
          // BUG-0408: die automatische Wiederaufnahme lässt Archivierte in Ruhe.
          if (!session.record.archived && (this.deps.autoResumeInterrupted || session.record.autoResumeOnLimit))
            this.deps.recovery.schedule(session);
          continue;
        }
        if (!session.handle) continue;
        const terminal =
          ["stopped", "error", "interrupted"].includes(session.record.status) ||
          (session.record.status === "parked" && !session.persistentWorker);
        if (terminal) continue;
        let report;
        try {
          let healthTimer: NodeJS.Timeout | undefined;
          try {
            report = await Promise.race([
              session.adapter.status(session.handle),
              new Promise<{ state: "broken"; detail: string }>((resolve) => {
                healthTimer = setTimeout(
                  () =>
                    resolve({
                      state: "broken",
                      detail: "Adapter-Heartbeat antwortet nicht (5 s).",
                    }),
                  5000,
                );
              }),
            ]);
          } finally {
            if (healthTimer) clearTimeout(healthTimer);
          }
        } catch (err) {
          // The health check itself failing is exactly the kind of
          // "unbekannter Ausfall" AGENTS.md rule 6 wants surfaced, not
          // silently retried forever.
          report = {
            state: "broken" as const,
            detail: err instanceof Error ? err.message : String(err),
          };
        }
        if (this.deps.isShuttingDown()) break;
        if (report.state === "down" || report.state === "broken") {
          if (
            isLoopAdapter(session.record.adapter) ||
            !VALID_TRANSITIONS[session.record.status].includes("interrupted")
          ) {
            await this.deps.setStatus(session, "error");
          } else
            await this.deps.interruption.interrupt(session, "adapter_down");
          await this.deps.emitSystem(session, "adapter.down", {
            state: report.state,
            detail: report.detail ?? null,
          });
        }
      }
    } finally {
      this.deps.setHeartbeatRunning(false);
    }
  }
}
