/**
 * EPIC-P101 T101.20 — Gruppe Steuerung & Warteschlange (ADR-0146 §3.5).
 * steerQueue / inFlightInputs bleiben in einem Baustein (Host).
 */
import type { Ack, SteerInput } from "@ancientvoid/contracts";
import type { QueuedPrompt } from "../domain/session-queue.ts";
import type { SteerMeta } from "../domain/session-state.ts";

export interface SteerSessionHost {
  steer(sessionId: string, input: SteerInput, actor?: string, meta?: SteerMeta): Promise<Ack>;
  queued(sessionId: string): QueuedPrompt[];
  sendQueuedNow(sessionId: string, queueId: string, actor?: string): Promise<Ack>;
  unqueue(sessionId: string, queueId: string, actor?: string): Promise<boolean>;
  editQueued(
    sessionId: string,
    queueId: string,
    patch: { text?: string | undefined; move?: "front" | "back" | undefined },
    actor?: string,
    options?: { allowSecrets?: boolean },
  ): Promise<Ack>;
}

export class SteerSession {
  private readonly host: SteerSessionHost;
  constructor(host: SteerSessionHost) {
    this.host = host;
  }
  execute(sessionId: string, input: SteerInput, actor?: string, meta?: SteerMeta): Promise<Ack> {
    return this.host.steer(sessionId, input, actor, meta);
  }
}

export class PromptQueue {
  private readonly host: SteerSessionHost;
  constructor(host: SteerSessionHost) {
    this.host = host;
  }
  list(sessionId: string): QueuedPrompt[] {
    return this.host.queued(sessionId);
  }
  sendNow(sessionId: string, queueId: string, actor?: string): Promise<Ack> {
    return this.host.sendQueuedNow(sessionId, queueId, actor);
  }
  remove(sessionId: string, queueId: string, actor?: string): Promise<boolean> {
    return this.host.unqueue(sessionId, queueId, actor);
  }
  edit(
    sessionId: string,
    queueId: string,
    patch: { text?: string | undefined; move?: "front" | "back" | undefined },
    actor?: string,
    options?: { allowSecrets?: boolean },
  ): Promise<Ack> {
    return this.host.editQueued(sessionId, queueId, patch, actor, options);
  }
}

export class SessionSteering {
  readonly steer: SteerSession;
  readonly queue: PromptQueue;
  constructor(host: SteerSessionHost) {
    this.steer = new SteerSession(host);
    this.queue = new PromptQueue(host);
  }
}
