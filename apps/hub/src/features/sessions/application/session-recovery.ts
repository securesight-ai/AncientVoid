import type { AdapterResume, NormalizedEvent, Ack } from "@ancientvoid/contracts";
import { limitWindow, type LiveSession } from "../domain/session-state.ts";
import { onceSession, TECHNICAL_TARGET_DETAILS } from "../domain/technical-target.ts";

interface Host {
  error(err: unknown): void;
  events(id: string): Promise<NormalizedEvent[]>;
  declaration(id: string): AdapterResume | undefined;
  emit(session: LiveSession, kind: string, payload: Record<string, unknown>): Promise<void>;
  resume(session: LiveSession): Promise<Ack>;
  /** EPIC-P117 T117.14 (ADR-0155 §4 „Wächter“): der Satz der Führungssperre — ein Ziel ohne `lead_arrived` wird nie automatisch fortgesetzt; null = frei. */
  leadRefusal(session: LiveSession): string | null;
  /** ADR-0076: global config — technical interruptions are only resumed
   * automatically when the hub is configured for it. The per-session limit
   * option (Nachtrag) never broadens this to other interrupt reasons. */
  autoResumeInterrupted(): boolean;
}

/** ADR-0076: bounded recovery through the existing input queue, never recursive. */
export class SessionRecovery {
  private readonly host: Host;
  private readonly pending = new Map<string, NodeJS.Timeout>();
  private readonly running = new Set<string>();
  private held: Map<string, LiveSession> | undefined;
  private closed = false;
  constructor(host: Host) { this.host = host; }

  /** BUG-0497: während des Wiederanlaufs nur vormerken — gestartet wird nach dem Räumschritt. */
  hold(): void {
    this.held ??= new Map();
  }

  release(): void {
    const held = this.held;
    this.held = undefined;
    for (const session of held?.values() ?? []) this.schedule(session);
  }

  schedule(session: LiveSession): void {
    const id = session.record.id;
    if (this.closed || this.pending.has(id) || this.running.has(id) || session.record.status !== "interrupted") return;
    if (this.held) {
      this.held.set(id, session);
      return;
    }
    const timer = setTimeout(() => {
      this.pending.delete(id);
      this.running.add(id);
      void this.attempt(session).catch(async (err: unknown) => {
        await this.host.emit(session, "session.recovery_blocked", { detail: String(err).slice(0, 500) });
      }).finally(() => this.running.delete(id)).catch(err => this.host.error(err));
    }, 250);
    timer.unref();
    this.pending.set(id, timer);
  }

  close(): void {
    this.closed = true;
    for (const timer of this.pending.values()) clearTimeout(timer);
    this.pending.clear();
    this.held = undefined;
  }

  private async attempt(session: LiveSession): Promise<void> {
    if (this.closed || session.record.status !== "interrupted") return;
    const locked = this.host.leadRefusal(session);
    if (locked) {
      await this.host.emit(session, "session.recovery_blocked", { detail: locked });
      return;
    }
    const events = await this.host.events(session.record.id);
    if (this.closed) return;
    const interrupt = events.findLast(e => e.payload.kind === "session.interrupted");
    if (interrupt?.payload.autoResumeEligible !== true) return;
    // ADR-0076 Nachtrag (Limit-Wiederaufnahme): Nur Limit-Unterbrechungen
    // fallen unter die ausdrückliche Option der Session — alle anderen
    // Gründe brauchen die globale Konfiguration.
    const limit = interrupt.payload.limit === true;
    if (!limit && !this.host.autoResumeInterrupted()) return;
    const window = limitWindow(events, Date.now());
    if (window.blockedUntil !== undefined) return; // Fenster läuft — still warten, kein Versuch verbraucht
    const after = events.filter(e => e.seq > interrupt.seq);
    if (limit && !window.known) {
      // Der Heartbeat fragt minütlich nach: dieselbe Unterbrechung wird einmal gemeldet, nicht jedes Mal.
      if (after.some(e => e.payload.kind === "session.recovery_blocked")) return;
      await this.host.emit(session, "session.recovery_blocked", { detail: "Der Provider nennt keine Freigabezeit für das Limit — Fenster selbst prüfen und dann weitermachen." });
      return;
    }
    if (after.some(e => e.payload.kind === "session.recovery_blocked")) return;
    // ADR-0155 §3: ein technisches Ziel wird nach einem Neustart nie wieder angestoßen — sichtbar gemeldet, nicht still.
    if (onceSession(events)) {
      await this.host.emit(session, "session.recovery_blocked", { detail: TECHNICAL_TARGET_DETAILS.wiederanlauf });
      return;
    }
    const declaration = this.host.declaration(session.record.adapter);
    let detail: string | undefined;
    if (!declaration?.auto || !declaration.hub || declaration.ref !== "native" || !session.record.nativeSessionId) {
      detail = "Automatische Fortsetzung nicht verfügbar — native Session oder Adapter-Unterstützung fehlt.";
    } else if ([...session.activities.values()].some(a => a.source === "external")) {
      detail = "Externe Hintergrundarbeit ist noch offen — vor einer Fortsetzung prüfen, damit keine doppelte Arbeit startet.";
    }
    const boundary = events.findLastIndex(e => e.payload.kind === "session.prompt" || (e.payload.kind === "session.turn_end" && e.payload.code === 0 && !e.payload.reason));
    const attempts = events.slice(boundary + 1).filter(e => e.payload.kind === "session.auto_resume_attempt").length;
    if (attempts >= 3) detail = "Drei Wiederanläufe ohne erfolgreichen Zugabschluss — bitte abbrechen oder an eine andere Session übergeben.";
    if (detail) {
      await this.host.emit(session, "session.recovery_blocked", { detail });
      return;
    }
    await this.host.emit(session, "session.auto_resume_attempt", { attempt: attempts + 1, interruptionSeq: interrupt.seq });
    const ack = await this.host.resume(session);
    if (!ack.ok && !this.closed && !["stopped", "parked"].includes(session.record.status)) {
      await this.host.emit(session, "session.recovery_blocked", { detail: ack.detail ?? "Wiederaufnahme fehlgeschlagen — bitte abbrechen oder übergeben." });
    }
  }
}
