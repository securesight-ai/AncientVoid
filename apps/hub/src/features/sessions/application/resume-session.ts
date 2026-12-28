/**
 * EPIC-P112 T112.52 — Gruppe L (Resume / Repair), ohne extends.
 */
import type {
  Ack,
  AdapterContext,
  EmittedEvent,
  PromptAttachment,
  SessionRecord,
  SessionStatus,
  SteerInput,
} from "@ancientvoid/contracts";
import {
  actorKind,
  classifyProviderError,
  providerErrorEvent,
} from "@ancientvoid/contracts";
import type { SteerMeta, LiveSession } from "../domain/session-state.ts";
import type { AdapterPort } from "./ports.ts";
import type { SessionInterruption } from "./session-interruption.ts";
import type { SessionOpen } from "./session-open.ts";
import type { SessionPlans } from "./session-plans.ts";
import type { SessionRules } from "./session-rules.ts";
import { ARCHIVED_DETAIL } from "./session-lifecycle-shared.ts";
import { TECHNICAL_TARGET_DETAILS } from "../domain/technical-target.ts";
import type { LeadGuard } from "./lead-guard.ts";

export interface SessionResumeDeps {
  releaseWriter?: ((id: string, native: string, cwd: string) => Promise<string | null>) | undefined;
  open: SessionOpen;
  registry: AdapterPort;
  interruption: SessionInterruption;
  steerQueue: Map<string, Promise<void>>;
  isShuttingDown: () => boolean;
  get: (sessionId: string) => SessionRecord | undefined;
  persist: (record: SessionRecord) => void;
  setStatus: (session: LiveSession, status: SessionStatus) => Promise<void>;
  emitSystem: (
    session: LiveSession,
    kind: string,
    payload: Record<string, unknown>,
  ) => Promise<void>;
  emitEvents: (session: LiveSession, events: EmittedEvent[]) => Promise<void>;
  emitPrompt: (
    session: LiveSession,
    text: string,
    actor?: string,
    attachments?: readonly PromptAttachment[],
  ) => Promise<void>;
  workspaceBlocked: (session: LiveSession) => string | null;
  claimDirectCheckout: (session: LiveSession) => string | null;
  /** ADR-0155 §3 (T117.10): die Einmal-Session — kein Resume, keine Reparatur, keine Wiederaufnahme. */
  once: (session: LiveSession) => Promise<boolean>;
  makeContext: (session: LiveSession) => AdapterContext;
  submitAndWait: (
    session: LiveSession,
    meta: SteerMeta | undefined,
    foreignWriter: string | null,
    actor: string | undefined,
    steerKind: SteerInput["kind"],
    submit: () => Promise<Ack>,
  ) => Promise<Ack>;
  rules: SessionRules;
  plans: SessionPlans;
  lead: LeadGuard; // EPIC-P117 T117.14: der Führungswächter (ADR-0155 §4)
  handoverDraft: (sessionId: string) => Promise<{
    prompt: string;
    adapter: string;
    model: string | null;
    reason: { category: string; title: string; detail: string } | null;
  }>;
}

export class SessionResume {
  private readonly deps: SessionResumeDeps;
  constructor(deps: SessionResumeDeps) {
    this.deps = deps;
  }

  /** ADR-0044: serialize native resume with every other session input. */
  resume(sessionId: string, actor?: string, release = false): Promise<Ack> {
    const previous = this.deps.steerQueue.get(sessionId) ?? Promise.resolve();
    const run = previous.then(() => this.resumeNow(sessionId, actor, release));
    const settled = run.then(
      () => undefined,
      () => undefined,
    );
    this.deps.steerQueue.set(sessionId, settled);
    void settled.then(() => {
      if (this.deps.steerQueue.get(sessionId) === settled)
        this.deps.steerQueue.delete(sessionId);
    });
    return run;
  }

  automaticResume(session: LiveSession): Promise<Ack> {
    const id = session.record.id;
    const previous = this.deps.steerQueue.get(id) ?? Promise.resolve();
    const run = previous.then(async (): Promise<Ack> => {
      await this.deps.interruption.settled(id);
      if (session.record.status !== "interrupted")
        return { ok: false, detail: "Zustand inzwischen geändert." };
      // ADR-0155 §3: ein technisches Ziel wird nie automatisch fortgesetzt — der Wächter steht auch hier.
      if (await this.deps.once(session)) return { ok: false, detail: TECHNICAL_TARGET_DETAILS.wiederanlauf };
      const locked = await this.deps.lead.guard(session);
      if (locked) return { ok: false, detail: locked };
      await this.deps.emitSystem(session, "session.resumed", {
        actor: "auto-resume",
        nativeSessionId: session.record.nativeSessionId,
      });
      const ack = await this.deps.submitAndWait(
        session,
        undefined,
        null,
        "auto-resume",
        "prompt",
        () =>
          this.deps.open.continueStopped(
            session,
            {
              kind: "prompt",
              text: "Die Arbeit wurde technisch unterbrochen. Setze den bestehenden Auftrag mit seinem bisherigen Kontext fort. Prüfe zuerst bereits erledigte Schritte und laufende Hintergrundarbeit; führe erledigte oder noch laufende Aktionen nicht doppelt aus.",
            },
            "auto-resume",
          ),
      );
      if (
        !ack.ok &&
        !this.deps.isShuttingDown() &&
        ["working"].includes(session.record.status)
      )
        await this.deps.setStatus(session, "error");
      return ack;
    });
    const settled = run.then(
      () => undefined,
      () => undefined,
    );
    this.deps.steerQueue.set(id, settled);
    void settled.then(() => {
      if (this.deps.steerQueue.get(id) === settled)
        this.deps.steerQueue.delete(id);
    });
    return run;
  }

  async resumeNow(sessionId: string, actor?: string, release = false): Promise<Ack> {
    if (actorKind(actor) !== "human" && actorKind(actor) !== "fleet")
      return {
        ok: false,
        detail: "Nur Menschen dürfen unterbrochene Sessions fortsetzen.",
      };
    await this.deps.interruption.settled(sessionId);
    const session = this.deps.open.openStopped(sessionId);
    if (session && (await this.deps.once(session))) return { ok: false, detail: TECHNICAL_TARGET_DETAILS.einmalSession };
    if (!session || (session.record.status !== "interrupted" && !(release && session.record.status === "error")))
      return { ok: false, detail: "Session ist nicht unterbrochen." };
    const leadBlocked = await this.deps.lead.guard(session);
    if (leadBlocked) return { ok: false, detail: leadBlocked };
    const declaration = this.deps.registry.get(session.record.adapter)
      ?.capabilities.resume;
    // ADR-0044: natives hub-Resume nur mit Deklaration; sonst Prompt-Fallback
    // (Mensch tippt Weitermachen → Fortsetzungsnachricht, ggf. mit native id).
    if (release) {
      const native = session.record.nativeSessionId;
      if (actorKind(actor) !== "human" || session.record.archived || session.record.adapter !== "codex" ||
          !native || !declaration?.hub || declaration.ref !== "native" || !this.deps.releaseWriter ||
          session.activities.size || this.deps.isShuttingDown() || !(await this.deps.interruption.writerConflict(sessionId, native)))
        return { ok: false, detail: "Writer-Reparatur derzeit nicht möglich." };
      if (session.record.nativeSessionId !== native || session.record.archived || !["error","interrupted"].includes(session.record.status))
        return { ok: false, detail: "Zustand inzwischen geändert." };
      const detail = await this.deps.releaseWriter(sessionId, native, session.workdir);
      if (detail) return { ok: false, detail };
      if (this.deps.isShuttingDown() || session.record.archived || !["error","interrupted"].includes(session.record.status))
        return { ok: false, detail: "Zustand inzwischen geändert." };
      const text = "Setze die unterbrochene Arbeit fort. Prüfe zuerst den Stand und vermeide doppelte Aktionen.";
      await this.deps.emitSystem(session, "session.resumed", { actor, nativeSessionId: native });
      await this.deps.emitPrompt(session, text, actor);
      return this.deps.open.continueStopped(session, { kind: "prompt", text }, actor);
    }
    const native = session.record.nativeSessionId;
    if (!declaration?.hub || declaration.ref !== "native" || !native) {
      await this.deps.emitSystem(session, "session.resume_fallback", {
        detail: !declaration?.hub || declaration.ref !== "native"
          ? "Adapter ohne natives Hub-Resume — fortsetzen mit Fortsetzungsnachricht."
          : "Provider-Session unbekannt — fortsetzen mit Fortsetzungsnachricht.",
        adapter: session.record.adapter,
      });
      await this.deps.emitPrompt(session, "Bitte setze die unterbrochene Arbeit fort.", actor);
      return this.deps.open.continueStopped(
        session,
        { kind: "prompt", text: "Bitte setze die unterbrochene Arbeit fort." },
        actor,
      );
    }
    session.abort.abort();
    session.abort = new AbortController();
    session.activeWorkers = 0;
    session.persistentWorker = false;
    const resumeSignal = session.abort.signal;
    const occupied = this.deps.claimDirectCheckout(session);
    if (occupied) return { ok: false, detail: occupied };
    const recreated = await this.deps.open.ensureWorkdir(session);
    // EPIC-P29: natives Fortsetzen braucht ebenfalls einen vorbereiteten
    // Workspace — bei Neuanlage des Worktree läuft das genehmigte Setup
    // erneut, ein verändertes Manifest blockiert (neue Freigabe = neuer Start).
    if (session.workspace) {
      const wsBlocked = this.deps.workspaceBlocked(session);
      if (wsBlocked) return { ok: false, detail: wsBlocked };
      if (recreated) {
        const reprepared = await this.deps.open.reprepareWorkspace(
          session,
          actor,
        );
        if (!reprepared.ok) return reprepared;
      }
    }
    await this.deps.plans.ensure(session);
    await this.deps.setStatus(session, "working");
    await this.deps.emitSystem(session, "session.resumed", {
      actor: actor ?? null,
      nativeSessionId: native,
    });
    const late = this.deps.lead.refusal(session); // unmittelbar vor dem Start — davor lagen awaits
    if (late) return { ok: false, detail: late };
    try {
      const handle = await session.adapter.start(
        {
          adapter: session.record.adapter,
          project: session.record.project,
          ...(session.record.model ? { model: session.record.model } : {}),
          args: {
            resumeSessionId: native,
            ...(session.record.permissionMode
              ? { permissionMode: session.record.permissionMode }
              : {}),
            ...(session.record.effort ? { effort: session.record.effort } : {}),
          },
        },
        this.deps.makeContext(session),
      );
      if (
        resumeSignal.aborted ||
        resumeSignal !== session.abort.signal ||
        this.deps.isShuttingDown()
      )
        return { ok: false, detail: "Fortsetzung wurde beendet." };
      session.handle = handle;
      session.record.controlMode = "controllable";
      this.deps.persist(session.record);
      // Promptless resume (cursor -p would be an empty turn) starts no worker.
      // Leaving the status on "working" looks like a hang with no error (BUG-0149).
      // ADR-0074: offene Aktivitäten sind echte Arbeit — kein Hang, kein idle.
      if (
        (session.activeWorkers ?? 0) === 0 &&
        !session.persistentWorker &&
        session.activities.size === 0 &&
        (session.record.status as string) === "working"
      ) {
        await this.deps.setStatus(session, "idle");
      }
      return { ok: true };
    } catch (err) {
      if (
        resumeSignal.aborted ||
        resumeSignal !== session.abort.signal ||
        this.deps.isShuttingDown()
      )
        return { ok: false, detail: "Fortsetzung wurde beendet." };
      const detail = err instanceof Error ? err.message : String(err);
      await this.deps.emitSystem(session, "session.resume_failed", { detail });
      if (detail.includes("already has an active writer")) {
        await this.deps.setStatus(session, "error");
        return { ok: false, detail };
      }
      if (classifyProviderError(detail).category !== "unknown") {
        await this.deps.emitEvents(session, [
          providerErrorEvent(session.record.adapter, detail),
        ]);
      }
      // Nach Crash/Neustart: natives Resume kann scheitern — Prompt-Fallback statt sticky error
      // (ADR-0044: kein stilles Zurück auf interrupted; Status bleibt working → continueStopped).
      await this.deps.emitSystem(session, "session.resume_fallback", {
        detail:
          "Natives Resume fehlgeschlagen — fortsetzen mit Fortsetzungsnachricht.",
        cause: detail,
        adapter: session.record.adapter,
      });
      await this.deps.emitPrompt(session, "Bitte setze die unterbrochene Arbeit fort.", actor);
      return this.deps.open.continueStopped(
        session,
        { kind: "prompt", text: "Bitte setze die unterbrochene Arbeit fort." },
        actor,
      );
    }
  }

  /** BUG-0126 (ADR-0070): repair a session whose native binding went stale
   * (the agent lost the provider session). Drops the dead binding, visibly,
   * and continues in the SAME session with the handover draft as the next
   * prompt — the hub tail is the only surviving context, so it is rebuilt
   * from there. Serialized like every other session input. */
  repair(sessionId: string, actor?: string): Promise<Ack> {
    const previous = this.deps.steerQueue.get(sessionId) ?? Promise.resolve();
    const run = previous.then(() => this.repairNow(sessionId, actor));
    const settled = run.then(
      () => undefined,
      () => undefined,
    );
    this.deps.steerQueue.set(sessionId, settled);
    void settled.then(() => {
      if (this.deps.steerQueue.get(sessionId) === settled)
        this.deps.steerQueue.delete(sessionId);
    });
    return run;
  }

  async repairNow(sessionId: string, actor?: string): Promise<Ack> {
    if (actorKind(actor) !== "human" && actorKind(actor) !== "fleet")
      return {
        ok: false,
        detail: "Nur Menschen dürfen eine Session reparieren.",
      };
    const session = this.deps.open.openStopped(sessionId);
    if (session && (await this.deps.once(session))) return { ok: false, detail: TECHNICAL_TARGET_DETAILS.einmalSession };
    if (!session) {
      const record = this.deps.get(sessionId);
      if (!record) return { ok: false, detail: "unknown session" };
      return {
        ok: false,
        detail: `Session mit Status „${record.status}" ist nicht reparierbar — Adapter registriert?`,
      };
    }
    // BUG-0408: Reparieren startet die Arbeit neu — eine archivierte Session bleibt beendet;
    // wer sie wiederhaben will, holt sie ausdrücklich aus dem Archiv.
    if (session.record.archived) return { ok: false, detail: ARCHIVED_DETAIL };
    const leadBlocked = await this.deps.lead.guard(session);
    if (leadBlocked) return { ok: false, detail: leadBlocked };
    const draft = await this.deps.handoverDraft(sessionId);
    // The one live shape that may repair: idle right after the adapter
    // degraded a lost native id (promptless resume/adoption) — the binding
    // is already fresh, only the context feed was missing.
    const idleLost =
      session.record.status === "idle" &&
      session.handle !== null &&
      draft.reason?.category === "session";
    if (
      !idleLost &&
      session.record.status !== "stopped" &&
      session.record.status !== "error" &&
      session.record.status !== "interrupted"
    ) {
      return {
        ok: false,
        detail: `Session läuft gerade (Status „${session.record.status}") — Reparieren gilt für steckengebliebene Sessions.`,
      };
    }
    if (idleLost) {
      await this.deps.emitPrompt(session, draft.prompt, actor);
      return this.deps.submitAndWait(
        session,
        undefined,
        null,
        actor,
        "prompt",
        () =>
          this.deps.rules.deliver(
            session,
            draft.prompt,
            (text) =>
              session.adapter.steer(
                session.handle!,
                { kind: "prompt", text },
                this.deps.makeContext(session),
              ),
            { accepted: (ack) => ack.ok },
          ),
      );
    }
    const stale = session.record.nativeSessionId;
    if (stale) {
      // Field name `staleNativeId` on purpose: the record fold pins every
      // payload field `nativeSessionId` — that one must not resurrect.
      await this.deps.emitSystem(session, "session.native_binding_dropped", {
        staleNativeId: stale,
        actor: actor ?? null,
        detail:
          "Provider-Session nicht mehr vorhanden — Kontext wird aus dem Verlauf neu aufgebaut",
      });
      session.record.nativeSessionId = null;
      this.deps.persist(session.record);
    }
    await this.deps.emitPrompt(session, draft.prompt, actor);
    return this.deps.open.continueStopped(
      session,
      { kind: "prompt", text: draft.prompt },
      actor,
    );
  }
}
