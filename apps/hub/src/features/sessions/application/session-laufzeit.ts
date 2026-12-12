/**
 * EPIC-P112 T112.46 — veränderlicher Session-Zustand + Signale (ADR-0146 D5).
 * Ports und Use-Case-Gruppen gehören nicht hierher.
 */
import type { WsStreamFrames } from "@ancientvoid/contracts";
import type { LiveSession } from "../domain/session-state.ts";
import type { AdapterUsageSnapshot } from "./session-queries.ts";

/** Rückwege zwischen Gruppen — Abonnement statt nachträglicher Callbacks. */
export type SessionSignalName =
  | "events-appended"
  | "status-changed"
  | "turn-ended"
  | "notification-stored";

export type SessionSignalPayload = {
  "events-appended": { sessionId: string };
  "status-changed": { sessionId: string; status: string };
  "turn-ended": { sessionId: string };
  "notification-stored": { sessionId: string; notificationId: number };
};

export class SessionSignale {
  private readonly listeners = new Map<SessionSignalName, Set<(payload: never) => void>>();

  on<K extends SessionSignalName>(name: K, listener: (payload: SessionSignalPayload[K]) => void): () => void {
    let set = this.listeners.get(name);
    if (!set) {
      set = new Set();
      this.listeners.set(name, set);
    }
    const born = set;
    const wrapped = listener as (payload: never) => void;
    born.add(wrapped);
    return () => {
      born.delete(wrapped);
      if (born.size === 0) this.listeners.delete(name);
    };
  }

  emit<K extends SessionSignalName>(name: K, payload: SessionSignalPayload[K]): void {
    const set = this.listeners.get(name);
    if (!set) return;
    for (const listener of set) {
      try {
        (listener as (payload: SessionSignalPayload[K]) => void)(payload);
      } catch {
        // Ein kaputter Abonnent blockiert keinen anderen Rückweg.
      }
    }
  }
}

/** Nur Laufzeit-Zustand der Sessions-Kette — keine Ports. */
export class SessionLaufzeit {
  readonly live = new Map<string, LiveSession>();
  readonly steerQueue = new Map<string, Promise<void>>();
  readonly inFlightInputs = new Map<string, Set<string>>();
  readonly draining = new Set<string>();
  readonly uncertainQueue = new Set<string>();
  readonly frameSubscribers = new Map<string, Set<(frames: WsStreamFrames) => void>>();
  readonly usageByAdapter = new Map<string, AdapterUsageSnapshot>();
  readonly recordingEvaluations = new Set<string>();
  shuttingDown = false;
  heartbeatRunning = false;
  readonly signale = new SessionSignale();
}
