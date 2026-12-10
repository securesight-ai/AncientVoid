import { existsSync } from "node:fs";
import type { Ack, SteerInput } from "@ancientvoid/contracts";
import { isCompactionCommand, actorKind, classifyProviderError, providerErrorEvent } from "@ancientvoid/contracts";
import { type SteerMeta, type LiveSession } from "../domain/session-state.ts";
import {
  skillNameFromEvents,
  nativeIdFromEvents,
  nativeIdFromWorkerLog,
} from "../../../../../../packages/core/src/modules/sessions/session-state.ts";
import { SessionManagerWorkspace } from "../../../../../../packages/core/src/modules/sessions/session-manager-workspace.ts";

/** T106.61: open / resume / repair slice. */
export abstract class SessionLifecycleOpen extends SessionManagerWorkspace {
  protected abstract submitAndWait(
    session: LiveSession,
    meta: SteerMeta | undefined,
    foreignWriter: string | null,
    actor: string | undefined,
    steerKind: SteerInput["kind"],
    submit: () => Promise<Ack>,
  ): Promise<Ack>;
  protected override openStopped(sessionId: string): LiveSession | undefined {
    const existing = this.live.get(sessionId);
    if (existing) return existing;
    const record = this.get(sessionId);
    // "error" too: a dead run (hub restart, crashed worker) must stay
    // continuable — the user's way back into a session is a new prompt.
    if (!record || (record.status !== "stopped" && record.status !== "error" && record.status !== "interrupted")) return undefined;
    const registered = this.registry.get(record.adapter);
    if (!registered) return undefined;
    const isolated =
      record.worktreeSha !== null && this.worktrees !== undefined && existsSync(this.worktrees.pathFor(record.id));
    const workdir = isolated && this.worktrees ? this.worktrees.pathFor(record.id) : record.project;
    const session: LiveSession = {
      record,
      adapter: registered.adapter,
      handle: null,
      activities: new Map(),
      abort: new AbortController(),
      subscribers: new Set(),
      workdir,
      worktreeIsolated: isolated,
      budgetWarned: record.budgetUsd !== null && record.costUsd >= record.budgetUsd * 0.8,
    };
    this.live.set(sessionId, session);
    return session;
  }

  protected async promptWithSkill(session: LiveSession, text: string, opts: { resumed?: boolean } = {}): Promise<string> {
    if (!session.skillName || isCompactionCommand(text)) return text;
    // ADR-0100 (EPIC-P72): nativeSkills-Adapter expandieren selbst — nie
    // injizieren. Bei fortbestehendem Kontext wird der Block nur einmal
    // geliefert; ein Neustart ohne Resume (resumed === false) ist neu.
    const caps = this.registry.get(session.record.adapter)?.capabilities;
    if (caps?.nativeSkills === true) return text;
    if (caps?.nativeResume !== "none" && session.skillChainInjected && opts.resumed !== false) return text;
    const chain = await this.collaborators.skills.resolveSkillChain(session.record.project, session.skillName);
    if (!chain) {
      await this.emitSystem(session, "session.skill_chain_missing", { skill: session.skillName });
      return text;
    }
    return this.collaborators.skills.withSkillChain(text, chain.block);
  }

  /** The worktree of an isolated session can be gone (EPIC-P14: archiving
   * frees clean ones). Its path is fixed per session, so bringing it back
   * keeps `ctx.workdir` valid; the base moves to the project's current HEAD,
   * which loses nothing because only clean worktrees are ever removed.
   * EPIC-P29: returns whether the worktree was (re-)created — a fresh
   * worktree lacks the workspace's declared files and steps. */
  protected async ensureWorkdir(session: LiveSession): Promise<boolean> {
    // ADR-0057: ein direkter Arbeitsort wird nie angelegt, ersetzt oder durch einen Worktree ausgetauscht.
    if (session.record.workspaceMode === "direct") return false;
    if (!this.worktrees || existsSync(session.workdir)) return false;
    let recreated = false;
    try {
      const created = await this.worktrees.create(session.record.id, session.record.project, {
        mainSync: this.mainSyncSettings?.(session.record.project),
      });
      if (created) {
        session.workdir = created.path;
        session.worktreeIsolated = true;
        session.record.worktreeSha = created.baseSha;
        recreated = true;
        await this.emitMainSyncBaseEvent(session, created.base);
      } else {
        session.workdir = session.record.project;
        session.worktreeIsolated = false;
      }
    } catch (err) {
      session.workdir = session.record.project;
      session.worktreeIsolated = false;
      await this.emitSystem(session, "session.worktree_failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return recreated;
  }

  /**
   * EPIC-P29: Setup nach Worktree-Neuanlage — nur mit bereits genehmigtem
   * Hash am aktuellen Basis-SHA. Ein geändertes Manifest braucht einen neuen
   * Start (neue Zustimmung), nie einen Strohmann-Retry. Läuft nie im
   * Projektordner des Nutzers (dann gilt der Workspace als nicht
   * reproduzierbar).
   */
  protected async reprepareWorkspace(session: LiveSession, actor?: string): Promise<Ack> {
    if (!session.worktreeIsolated) return { ok: false, detail: "Worktree nicht mehr vorhanden — Workspace nicht reproduzierbar" };
    const baseSha = session.record.worktreeSha ?? session.workspace?.baseSha ?? null;
    const resolved = await this.collaborators.workspace.resolveManifest(session.record.project, baseSha);
    if (resolved.status === "none") return { ok: true }; // kein Manifest mehr: alter Pfad
    if (resolved.status === "invalid") return { ok: false, detail: `Manifest ungültig: ${resolved.reason}` };
    const gate = this.collaborators.workspace.gateManifest(resolved, session.record.project, baseSha);
    if (!gate.ok) {
      return { ok: false, detail: gate.kind === "invalid" ? gate.reason : "geändertes Manifest braucht eine neue Freigabe — bitte neuen Start" };
    }
    const ok = await this.runWorkspaceSetup(session, gate.manifest, gate.manifestHash, baseSha ?? "", actor ?? null, "retry");
    return ok ? { ok: true, detail: "Workspace erneut vorbereitet" } : { ok: false, detail: "Setup nach Worktree-Neuanlage fehlgeschlagen" };
  }

  /** A stopped run keeps its provider session id. A new prompt spawns the CLI again. */
  protected override async continueStopped(
    session: LiveSession,
    input: Extract<SteerInput, { kind: "prompt" }>,
    actor?: string,
  ): Promise<Ack> {
    session.abort.abort();
    session.abort = new AbortController();
    session.activeWorkers = 0;
    session.persistentWorker = false;
    const continuationSignal = session.abort.signal;
    session.turnFailed = false;
    session.mainTurnIdle = false;
    if (session.activities.size) {
      // Ein toter Provider kann keine offenen Provider-Aktivitäten mehr
      // beenden — die ends stehen im Journal, damit die K7-Faltung (ADR-0074)
      // sie nach einem Neustart nicht wieder als offen falten kann.
      for (const [id, work] of [...session.activities]) {
        if (work.source === "external") continue;
        session.activities.delete(id);
        await this.emitSystem(session, "session.activity_end", { id, code: 1 });
      }
      await this.emitSystem(session, "session.activities_reset", {});
    }
    const events = await this.store.replay(session.record.id);
    // EPIC-P29: der Workspace-Zustand einer wiedergeöffneten Session kommt
    // aus den Events (K7-Faltung) — nie aus Erinnerung.
    if (session.workspace === undefined) {
      const folded = this.collaborators.workspace.foldWorkspaceState(events);
      if (folded) {
        session.workspace = { phase: folded.phase, manifestHash: folded.manifestHash ?? "", baseSha: session.record.worktreeSha ?? "", pendingApprovalId: null };
      }
    }
    const wsBlocked = this.workspaceBlocked(session);
    if (wsBlocked) return { ok: false, detail: wsBlocked };
    if (!session.skillName || !session.record.nativeSessionId) {
      if (!session.skillName) {
        const skill = skillNameFromEvents(events);
        if (skill) session.skillName = skill;
      }
      if (!session.record.nativeSessionId) {
        const native = nativeIdFromEvents(events) ?? (await nativeIdFromWorkerLog(this.store.directory(), session.record.id));
        if (native) session.record.nativeSessionId = native;
      }
    }
    const occupied = this.claimDirectCheckout(session);
    if (occupied) return { ok: false, detail: occupied };
    const recreated = await this.ensureWorkdir(session);
    // EPIC-P29: ein frisch wiederangelegter Worktree hat die deklarierten
    // Dateien/Schritte nicht — Setup (gleicher, bereits genehmigter Hash)
    // läuft erneut, bevor der Agent etwas sieht.
    if (recreated && session.workspace) {
      const reprepared = await this.reprepareWorkspace(session, actor);
      if (!reprepared.ok) return reprepared;
    }
    const converted = this.withAttachments(session, { text: await this.promptWithSkill(session, input.text, { resumed: Boolean(session.record.nativeSessionId) }), attachments: input.attachments });
    const text = converted.text;
    await this.setStatus(session, "working");
    const native = session.record.nativeSessionId;
    if (!native) {
      await this.emitSystem(session, "session.resume_without_native_id", {
        detail: "Provider-Session unbekannt, der Prompt startet einen neuen Lauf",
      });
    }
    try {
      const handle = await session.adapter.start(
        {
          adapter: session.record.adapter,
          project: session.record.project,
          prompt: text,
          ...(converted.attachments ? { attachments: converted.attachments } : {}),
          ...(session.record.model ? { model: session.record.model } : {}),
          args: {
            ...(session.record.permissionMode ? { permissionMode: session.record.permissionMode } : {}),
            ...(session.skillName ? { skill: session.skillName } : {}),
            ...(native ? { resumeSessionId: native } : {}),
          },
        },
        this.makeContext(session),
      );
      if (this.shuttingDown || continuationSignal.aborted || continuationSignal !== session.abort.signal) return { ok: false, detail: "Fortsetzung wurde beendet." };
      session.handle = handle;
      await this.emitSystem(session, "session.continued", { actor: actor ?? null, nativeSessionId: native });
      return { ok: true };
    } catch (err) {
      if (this.shuttingDown || continuationSignal.aborted || continuationSignal !== session.abort.signal) return { ok: false, detail: "Fortsetzung wurde beendet." };
      await this.setStatus(session, "error");
      await this.emitSystem(session, "session.start_failed", {
        error: err instanceof Error ? err.message : String(err),
      });
      return { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** ADR-0044: serialize native resume with every other session input. */
  protected resumeImpl(sessionId: string, actor?: string): Promise<Ack> {
    const previous = this.steerQueue.get(sessionId) ?? Promise.resolve();
    const run = previous.then(() => this.resumeNow(sessionId, actor));
    const settled = run.then(() => undefined, () => undefined);
    this.steerQueue.set(sessionId, settled);
    void settled.then(() => { if (this.steerQueue.get(sessionId) === settled) this.steerQueue.delete(sessionId); });
    return run;
  }

  protected override automaticResume(session: LiveSession): Promise<Ack> {
    const id = session.record.id;
    const previous = this.steerQueue.get(id) ?? Promise.resolve();
    const run = previous.then(async (): Promise<Ack> => {
      await this.interruption.settled(id);
      if (session.record.status !== "interrupted") return { ok: false, detail: "Zustand inzwischen geändert." };
      await this.emitSystem(session, "session.resumed", { actor: "auto-resume", nativeSessionId: session.record.nativeSessionId });
      const ack = await this.submitAndWait(session, undefined, null, "auto-resume", "prompt", () => this.continueStopped(session, { kind: "prompt", text: "Die Arbeit wurde technisch unterbrochen. Setze den bestehenden Auftrag mit seinem bisherigen Kontext fort. Prüfe zuerst bereits erledigte Schritte und laufende Hintergrundarbeit; führe erledigte oder noch laufende Aktionen nicht doppelt aus." }, "auto-resume"));
      if (!ack.ok && !this.shuttingDown && ["working"].includes(session.record.status)) await this.setStatus(session, "error");
      return ack;
    });
    const settled = run.then(() => undefined, () => undefined);
    this.steerQueue.set(id, settled);
    void settled.then(() => { if (this.steerQueue.get(id) === settled) this.steerQueue.delete(id); });
    return run;
  }

  protected async resumeNow(sessionId: string, actor?: string): Promise<Ack> {
    if (actorKind(actor) !== "human" && actorKind(actor) !== "fleet") return { ok: false, detail: "Nur Menschen dürfen unterbrochene Sessions fortsetzen." };
    await this.interruption.settled(sessionId);
    const session = this.openStopped(sessionId);
    if (!session || session.record.status !== "interrupted") return { ok: false, detail: "Session ist nicht unterbrochen." };
    const declaration = this.registry.get(session.record.adapter)?.capabilities.resume;
    // ADR-0044: natives hub-Resume nur mit Deklaration; sonst Prompt-Fallback
    // (Mensch tippt Weitermachen → Fortsetzungsnachricht, ggf. mit native id).
    if (!declaration?.hub || declaration.ref !== "native") {
      const detail = "Adapter ohne natives Hub-Resume — fortsetzen mit Fortsetzungsnachricht.";
      await this.emitSystem(session, "session.resume_fallback", { detail, adapter: session.record.adapter });
      await this.emitPrompt(session, "Bitte setze die unterbrochene Arbeit fort.", actor);
      return this.continueStopped(session, { kind: "prompt", text: "Bitte setze die unterbrochene Arbeit fort." }, actor);
    }
    const native = session.record.nativeSessionId;
    if (!native) {
      // Hub sagt „kann native“, ID fehlt trotzdem: ehrlich fallbacken statt Button-Tot.
      await this.emitSystem(session, "session.resume_fallback", {
        detail: "Provider-Session unbekannt — fortsetzen mit Fortsetzungsnachricht.",
        adapter: session.record.adapter,
      });
      await this.emitPrompt(session, "Bitte setze die unterbrochene Arbeit fort.", actor);
      return this.continueStopped(session, { kind: "prompt", text: "Bitte setze die unterbrochene Arbeit fort." }, actor);
    }
    session.abort.abort();
    session.abort = new AbortController();
    session.activeWorkers = 0;
    session.persistentWorker = false;
    const resumeSignal = session.abort.signal;
    const occupied = this.claimDirectCheckout(session);
    if (occupied) return { ok: false, detail: occupied };
    const recreated = await this.ensureWorkdir(session);
    // EPIC-P29: natives Fortsetzen braucht ebenfalls einen vorbereiteten
    // Workspace — bei Neuanlage des Worktree läuft das genehmigte Setup
    // erneut, ein verändertes Manifest blockiert (neue Freigabe = neuer Start).
    if (session.workspace) {
      const wsBlocked = this.workspaceBlocked(session);
      if (wsBlocked) return { ok: false, detail: wsBlocked };
      if (recreated) {
        const reprepared = await this.reprepareWorkspace(session, actor);
        if (!reprepared.ok) return reprepared;
      }
    }
    await this.setStatus(session, "working");
    await this.emitSystem(session, "session.resumed", { actor: actor ?? null, nativeSessionId: native });
    try {
      const handle = await session.adapter.start({
        adapter: session.record.adapter, project: session.record.project,
        ...(session.record.model ? { model: session.record.model } : {}),
        args: { resumeSessionId: native, ...(session.record.permissionMode ? { permissionMode: session.record.permissionMode } : {}) },
      }, this.makeContext(session));
      if (resumeSignal.aborted || resumeSignal !== session.abort.signal || this.shuttingDown) return { ok: false, detail: "Fortsetzung wurde beendet." };
      session.handle = handle;
      session.record.controlMode = "controllable";
      this.persist(session.record);
      // Promptless resume (cursor -p would be an empty turn) starts no worker.
      // Leaving the status on "working" looks like a hang with no error (BUG-0149).
      // ADR-0074: offene Aktivitäten sind echte Arbeit — kein Hang, kein idle.
      if ((session.activeWorkers ?? 0) === 0 && !session.persistentWorker && session.activities.size === 0 && (session.record.status as string) === "working") {
        await this.setStatus(session, "idle");
      }
      return { ok: true };
    } catch (err) {
      if (resumeSignal.aborted || resumeSignal !== session.abort.signal || this.shuttingDown) return { ok: false, detail: "Fortsetzung wurde beendet." };
      const detail = err instanceof Error ? err.message : String(err);
      await this.emitSystem(session, "session.resume_failed", { detail });
      if (classifyProviderError(detail).category !== "unknown") {
        await this.emitEvents(session, [providerErrorEvent(session.record.adapter, detail)]);
      }
      // Nach Crash/Neustart: natives Resume kann scheitern — Prompt-Fallback statt sticky error
      // (ADR-0044: kein stilles Zurück auf interrupted; Status bleibt working → continueStopped).
      await this.emitSystem(session, "session.resume_fallback", {
        detail: "Natives Resume fehlgeschlagen — fortsetzen mit Fortsetzungsnachricht.",
        cause: detail,
        adapter: session.record.adapter,
      });
      await this.emitPrompt(session, "Bitte setze die unterbrochene Arbeit fort.", actor);
      return this.continueStopped(session, { kind: "prompt", text: "Bitte setze die unterbrochene Arbeit fort." }, actor);
    }
  }

  /** BUG-0126 (ADR-0070): repair a session whose native binding went stale
   * (the agent lost the provider session). Drops the dead binding, visibly,
   * and continues in the SAME session with the handover draft as the next
   * prompt — the hub tail is the only surviving context, so it is rebuilt
   * from there. Serialized like every other session input. */
  protected repairImpl(sessionId: string, actor?: string): Promise<Ack> {
    const previous = this.steerQueue.get(sessionId) ?? Promise.resolve();
    const run = previous.then(() => this.repairNow(sessionId, actor));
    const settled = run.then(() => undefined, () => undefined);
    this.steerQueue.set(sessionId, settled);
    void settled.then(() => { if (this.steerQueue.get(sessionId) === settled) this.steerQueue.delete(sessionId); });
    return run;
  }

  protected async repairNow(sessionId: string, actor?: string): Promise<Ack> {
    if (actorKind(actor) !== "human" && actorKind(actor) !== "fleet") return { ok: false, detail: "Nur Menschen dürfen eine Session reparieren." };
    const session = this.openStopped(sessionId);
    if (!session) {
      const record = this.get(sessionId);
      if (!record) return { ok: false, detail: "unknown session" };
      return { ok: false, detail: `Session mit Status „${record.status}" ist nicht reparierbar — Adapter registriert?` };
    }
    const draft = await this.handoverDraft(sessionId);
    // The one live shape that may repair: idle right after the adapter
    // degraded a lost native id (promptless resume/adoption) — the binding
    // is already fresh, only the context feed was missing.
    const idleLost = session.record.status === "idle" && session.handle !== null && draft.reason?.category === "session";
    if (!idleLost && session.record.status !== "stopped" && session.record.status !== "error" && session.record.status !== "interrupted") {
      return { ok: false, detail: `Session läuft gerade (Status „${session.record.status}") — Reparieren gilt für steckengebliebene Sessions.` };
    }
    if (idleLost) {
      await this.emitPrompt(session, draft.prompt, actor);
      return this.submitAndWait(session, undefined, null, actor, "prompt", () =>
        session.adapter.steer(session.handle!, { kind: "prompt", text: draft.prompt }, this.makeContext(session)));
    }
    const stale = session.record.nativeSessionId;
    if (stale) {
      // Field name `staleNativeId` on purpose: the record fold pins every
      // payload field `nativeSessionId` — that one must not resurrect.
      await this.emitSystem(session, "session.native_binding_dropped", {
        staleNativeId: stale,
        actor: actor ?? null,
        detail: "Provider-Session nicht mehr vorhanden — Kontext wird aus dem Verlauf neu aufgebaut",
      });
      session.record.nativeSessionId = null;
      this.persist(session.record);
    }
    await this.emitPrompt(session, draft.prompt, actor);
    return this.continueStopped(session, { kind: "prompt", text: draft.prompt }, actor);
  }

  /** Steers of one session run one after another. Input-id, revision and
   * lease checks only hold if no second steer passes them while the first
   * is still awaiting (BUG-0017: two clients reopened a stopped run twice). */
}
