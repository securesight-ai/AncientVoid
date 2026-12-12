import type { VoiceCaptureCommand, VoiceCapturePresence, VoiceCaptureState } from "@ancientvoid/contracts";
import type { Ids } from "./ids.ts";

const STATUS_WINDOW_MS = 15_000;
const RATE_WINDOW_MS = 60_000;
const STARTS_PER_WINDOW = 6;

/** The authenticated adapter supplies this identity, never a request body. */
interface VoiceDevice {
  account: string;
  id: string;
}

interface DeviceConnection {
  identity: VoiceDevice;
  presence: VoiceCapturePresence;
  updatedAt: number;
  deliver: (command: VoiceCaptureCommand) => boolean;
}

interface Capture {
  owner: string;
  target: DeviceConnection;
  state: VoiceCaptureState | null;
  deadline: number;
  stopSent: boolean;
}

type StartResult = { ok: true; requestId: string }
  | { ok: false; reason: "offline" | "background" | "busy" | "rate_limited" };

function key(device: VoiceDevice): string {
  return JSON.stringify([device.account, device.id]);
}

function active(capture: Capture): boolean {
  return capture.state === null || capture.state.state === "listening";
}

export class VoiceDeviceChannel {
  private readonly connections = new Map<string, DeviceConnection>();
  private readonly captures = new Map<string, Capture>();
  private readonly starts = new Map<string, number[]>();
  private readonly ids: Ids;

  constructor(ids: Ids) {
    this.ids = ids;
  }

  register(identity: VoiceDevice, presence: VoiceCapturePresence, now: number,
    deliver: DeviceConnection["deliver"]) {
    const id = key(identity);
    const connection = { identity, presence, updatedAt: now, deliver };
    this.connections.set(id, connection);
    return {
      update: (next: VoiceCapturePresence, at: number) => {
        if (this.connections.get(id) !== connection) return;
        connection.presence = next;
        connection.updatedAt = at;
      },
      close: () => {
        if (this.connections.get(id) === connection) this.connections.delete(id);
      },
      report: (state: VoiceCaptureState, at: number) => this.report(connection, state, at),
    };
  }

  start(source: VoiceDevice, sourceLabel: string, now: number): StartResult {
    this.prune(now);
    const caller = key(source);
    const attempts = this.starts.get(caller) ?? [];
    if (attempts.length >= STARTS_PER_WINDOW) return { ok: false, reason: "rate_limited" };
    this.starts.set(caller, [...attempts, now]);
    const pc = [...this.connections.values()]
      .filter((entry) => entry.identity.account === source.account && entry.presence.form === "pc");
    if (pc.length === 0) return { ok: false, reason: "offline" };
    const target = pc.filter((entry) => entry.presence.visible).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (target === undefined) return { ok: false, reason: "background" };
    if ([...this.captures.values()].some((capture) => active(capture) &&
      (capture.target === target || capture.owner === caller))) return { ok: false, reason: "busy" };

    const requestId = this.ids.newId();
    this.captures.set(requestId, {
      owner: caller, target, state: null, deadline: now + STATUS_WINDOW_MS, stopSent: false,
    });
    if (target.deliver({ type: "voice.capture_requested", requestId, source: sourceLabel })) {
      return { ok: true, requestId };
    }
    this.captures.delete(requestId);
    return { ok: false, reason: "offline" };
  }

  stop(source: VoiceDevice, requestId: string, now: number): boolean {
    const capture = this.get(source, requestId, now);
    if (capture === null || !active(capture) || capture.stopSent) return false;
    capture.stopSent = true;
    if (capture.target.deliver({ type: "voice.capture_stop", requestId })) return true;
    this.fail(capture, requestId, "offline", now);
    return false;
  }

  state(source: VoiceDevice, requestId: string, now: number): VoiceCaptureState | null {
    return this.get(source, requestId, now)?.state ?? null;
  }

  private get(source: VoiceDevice, requestId: string, now: number): Capture | null {
    this.prune(now);
    const capture = this.captures.get(requestId);
    return capture?.owner === key(source) ? capture : null;
  }

  private report(connection: DeviceConnection, state: VoiceCaptureState, now: number): boolean {
    this.prune(now);
    const capture = this.captures.get(state.requestId);
    if (capture === undefined || capture.target !== connection || !active(capture)) return false;
    // A terminal success can only follow an observed start. Failure can reject a request immediately.
    if (capture.state === null && state.state !== "listening" && state.state !== "failed") return false;
    capture.state = state;
    capture.deadline = now + STATUS_WINDOW_MS;
    return true;
  }

  private fail(capture: Capture, requestId: string, reason: "offline" | "timeout", now: number): void {
    capture.state = { type: "voice.capture_state", requestId, state: "failed", reason };
    capture.deadline = now + STATUS_WINDOW_MS;
  }

  private prune(now: number): void {
    for (const [id, capture] of this.captures) {
      if (!active(capture)) {
        if (capture.deadline <= now) this.captures.delete(id);
      } else if (this.connections.get(key(capture.target.identity)) !== capture.target) {
        this.fail(capture, id, "offline", now);
      } else if (capture.deadline <= now) {
        this.fail(capture, id, "timeout", now);
      }
    }
    for (const [id, started] of this.starts) {
      const current = started.filter((at) => at > now - RATE_WINDOW_MS);
      if (current.length === 0) this.starts.delete(id);
      else this.starts.set(id, current);
    }
  }
}
