/**
 * EPIC-P112 T112.52 — Gruppe L (Open / Continue / Workdir), ohne extends.
 * I/O nur über injizierte Ports (N6 / application-ohne-io).
 */
import type {
  Ack,
  AdapterContext,
  MainSyncSettings,
  PromptAttachment,
  SessionRecord,
  SessionStatus,
  SteerInput,
  WorkspaceManifest,
} from "@ancientvoid/contracts";
import { createPlanState, foldPlan, isCompactionCommand } from "@ancientvoid/contracts";
import {
  skillNameFromEvents,
  nativeIdFromEvents,
  type LiveSession,
} from "../domain/session-state.ts";
import { closeActivity } from "../domain/activity-register.ts";
import type {
  AdapterPort,
  EventLog,
  SessionCollaborators,
} from "./ports.ts";
import type { Workplace, WorktreeBasis } from "./workspace-ports.ts";
import type { SessionRules } from "./session-rules.ts";
import { noteOnceSession, TECHNICAL_TARGET_DETAILS } from "../domain/technical-target.ts";
import type { LeadGuard, LeadGuardContext } from "./lead-guard.ts";
import { createLeadStand, foldLeadStand } from "../domain/session-links.ts";

export interface SessionOpenDeps {
  live: Map<string, LiveSession>;
  store: EventLog;
  registry: AdapterPort;
  worktrees: Workplace | undefined;
  collaborators: SessionCollaborators;
  isShuttingDown: () => boolean;
  pathExists: (path: string) => boolean;
  readNativeIdFromWorkerLog: (
    dataDir: string,
    sessionId: string,
  ) => Promise<string | undefined>;
  get: (sessionId: string) => SessionRecord | undefined;
  setStatus: (session: LiveSession, status: SessionStatus) => Promise<void>;
  emitSystem: (
    session: LiveSession,
    kind: string,
    payload: Record<string, unknown>,
  ) => Promise<void>;
  emitMainSyncBaseEvent: (
    session: LiveSession,
    base: WorktreeBasis,
  ) => Promise<void>;
  withAttachments: <
    T extends { text: string; attachments?: PromptAttachment[] | undefined },
  >(
    session: LiveSession,
    input: T,
  ) => T;
  workspaceBlocked: (session: LiveSession) => string | null;
  claimDirectCheckout: (session: LiveSession) => string | null;
  runWorkspaceSetup: (
    session: LiveSession,
    manifest: WorkspaceManifest,
    manifestHash: string,
    baseSha: string,
    actor: string | null,
    kind: "setup" | "retry",
  ) => Promise<boolean>;
  mainSyncSettings: ((projectPath: string) => MainSyncSettings) | undefined;
  rules: SessionRules;
  makeContext: (session: LiveSession) => AdapterContext;
  lead: LeadGuard; // EPIC-P117 T117.14: der Führungswächter (ADR-0155 §4) — unmittelbar vor `adapter.start`
}

export class SessionOpen {
  private readonly deps: SessionOpenDeps;
  constructor(deps: SessionOpenDeps) {
    this.deps = deps;
  }

  openStopped(sessionId: string): LiveSession | undefined {
    const existing = this.deps.live.get(sessionId);
    if (existing) return existing;
    const record = this.deps.get(sessionId);
    // "error" too: a dead run (hub restart, crashed worker) must stay
    // continuable — the user's way back into a session is a new prompt.
    if (
      !record ||
      (record.status !== "stopped" &&
        record.status !== "error" &&
        record.status !== "interrupted")
    )
      return undefined;
    const registered = this.deps.registry.get(record.adapter);
    if (!registered) return undefined;
    const isolated =
      record.worktreeSha !== null &&
      this.deps.worktrees !== undefined &&
      this.deps.pathExists(this.deps.worktrees.pathFor(record.id));
    const workdir =
      isolated && this.deps.worktrees
        ? this.deps.worktrees.pathFor(record.id)
        : record.project;
    const session: LiveSession = {
      record,
      adapter: registered.adapter,
      handle: null,
      activities: new Map(),
      abort: new AbortController(),
      subscribers: new Set(),
      workdir,
      worktreeIsolated: isolated,
      budgetWarned:
        record.budgetUsd !== null && record.costUsd >= record.budgetUsd * 0.8,
    };
    this.deps.live.set(sessionId, session);
    return session;
  }

  async promptWithSkill(
    session: LiveSession,
    text: string,
    opts: { resumed?: boolean } = {},
  ): Promise<string> {
    if (!session.skillName || isCompactionCommand(text)) return text;
    // ADR-0100 (EPIC-P72): nativeSkills-Adapter expandieren selbst — nie
    // injizieren. Bei fortbestehendem Kontext wird der Block nur einmal
    // geliefert; ein Neustart ohne Resume (resumed === false) ist neu.
    const caps = this.deps.registry.get(session.record.adapter)?.capabilities;
    // Ausnahme (EPIC-P114): einen Skill nur aus `.agents/skills` findet er nicht.
    if (caps?.nativeSkills === true) {
      session.skillByHub ??= (await this.deps.collaborators.skills.resolveSkillChain(session.record.project, session.skillName))?.agentsOnly === true;
      if (!session.skillByHub) return text;
    }
    if (
      caps?.nativeResume !== "none" &&
      session.skillChainInjected &&
      opts.resumed !== false
    )
      return text;
    const chain = await this.deps.collaborators.skills.resolveSkillChain(
      session.record.project,
      session.skillName,
    );
    if (!chain) {
      await this.deps.emitSystem(session, "session.skill_chain_missing", {
        skill: session.skillName,
      });
      return text;
    }
    return this.deps.collaborators.skills.withSkillChain(text, chain.block);
  }

  /** The worktree of an isolated session can be gone (EPIC-P14: archiving
   * frees clean ones). Its path is fixed per session, so bringing it back
   * keeps `ctx.workdir` valid; the base moves to the project's current HEAD,
   * which loses nothing because only clean worktrees are ever removed.
   * EPIC-P29: returns whether the worktree was (re-)created — a fresh
   * worktree lacks the workspace's declared files and steps. */
  async ensureWorkdir(session: LiveSession): Promise<boolean> {
    // ADR-0057: ein direkter Arbeitsort wird nie angelegt, ersetzt oder durch einen Worktree ausgetauscht.
    if (session.record.workspaceMode === "direct") return false;
    if (!this.deps.worktrees || this.deps.pathExists(session.workdir)) return false;
    let recreated = false;
    try {
      const created = await this.deps.worktrees.create(
        session.record.id,
        session.record.project,
        {
          mainSync: this.deps.mainSyncSettings?.(session.record.project),
        },
      );
      if (created) {
        session.workdir = created.path;
        session.worktreeIsolated = true;
        session.record.worktreeSha = created.baseSha;
        recreated = true;
        await this.deps.emitMainSyncBaseEvent(session, created.base);
      } else {
        session.workdir = session.record.project;
        session.worktreeIsolated = false;
      }
    } catch (err) {
      session.workdir = session.record.project;
      session.worktreeIsolated = false;
      await this.deps.emitSystem(session, "session.worktree_failed", {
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
  async reprepareWorkspace(
    session: LiveSession,
    actor?: string,
  ): Promise<Ack> {
    if (!session.worktreeIsolated)
      return {
        ok: false,
        detail: "Worktree nicht mehr vorhanden — Workspace nicht reproduzierbar",
      };
    const baseSha =
      session.record.worktreeSha ?? session.workspace?.baseSha ?? null;
    const resolved = await this.deps.collaborators.workspace.resolveManifest(
      session.record.project,
      baseSha,
    );
    if (resolved.status === "none") return { ok: true }; // kein Manifest mehr: alter Pfad
    if (resolved.status === "invalid")
      return { ok: false, detail: `Manifest ungültig: ${resolved.reason}` };
    const gate = this.deps.collaborators.workspace.gateManifest(
      resolved,
      session.record.project,
      baseSha,
    );
    if (!gate.ok) {
      return {
        ok: false,
        detail:
          gate.kind === "invalid"
            ? gate.reason
            : "geändertes Manifest braucht eine neue Freigabe — bitte neuen Start",
      };
    }
    const ok = await this.deps.runWorkspaceSetup(
      session,
      gate.manifest,
      gate.manifestHash,
      baseSha ?? "",
      actor ?? null,
      "retry",
    );
    return ok
      ? { ok: true, detail: "Workspace erneut vorbereitet" }
      : { ok: false, detail: "Setup nach Worktree-Neuanlage fehlgeschlagen" };
  }

  /** A stopped run keeps its provider session id. A new prompt spawns the CLI again. `leadLaunch`: der Auftrag, dessen Schritt 5 hier sein Ziel fortsetzt (EPIC-P117 T117.14). */
  async continueStopped(
    session: LiveSession,
    input: Extract<SteerInput, { kind: "prompt" }>,
    actor?: string,
    /** ADR-0155 §2: die Einmalwahl — das Modell gilt für genau diesen neu geöffneten Zug. */
    turnModel?: string,
    /** EPIC-P117 T117.14 (ADR-0155 §4): der Auftrag, dessen Schritt 5 hier sein Ziel fortsetzt. */
    launch: LeadGuardContext = {},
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
        const closed = closeActivity(session, id, 1, new Date().toISOString());
        if (closed) await this.deps.emitSystem(session, "session.activity_end", { id, code: 1, endedAt: closed.endedAt });
      }
      await this.deps.emitSystem(session, "session.activities_reset", {});
    }
    const events = await this.deps.store.replay(session.record.id);
    // EPIC-P117 T117.10 (ADR-0155 §3): der letzte Ort vor jedem Wieder-Öffnen — eine Einmal-Session wird nie wieder geöffnet.
    if (noteOnceSession(session, events)) return { ok: false, detail: TECHNICAL_TARGET_DETAILS.einmalSession };
    // EPIC-P117 T117.14 (ADR-0155 §4 „Wächter“): wer nicht führt, setzt nichts fort — die Aufrufer prüfen vorher, hier gilt es unmittelbar vor dem Start.
    session.lead ??= foldLeadStand(createLeadStand(), events);
    session.plan ??= foldPlan(createPlanState(session.record.id), events); // ADR-0174
    const locked = () => this.deps.lead.refusal(session, launch);
    const early = locked();
    if (early) return { ok: false, detail: early };
    // EPIC-P29: der Workspace-Zustand einer wiedergeöffneten Session kommt
    // aus den Events (K7-Faltung) — nie aus Erinnerung.
    if (session.workspace === undefined) {
      const folded =
        this.deps.collaborators.workspace.foldWorkspaceState(events);
      if (folded) {
        session.workspace = {
          phase: folded.phase,
          manifestHash: folded.manifestHash ?? "",
          baseSha: session.record.worktreeSha ?? "",
          pendingApprovalId: null,
        };
      }
    }
    const wsBlocked = this.deps.workspaceBlocked(session);
    if (wsBlocked) return { ok: false, detail: wsBlocked };
    if (!session.skillName || !session.record.nativeSessionId) {
      if (!session.skillName) {
        const skill = skillNameFromEvents(events);
        if (skill) session.skillName = skill;
      }
      if (!session.record.nativeSessionId) {
        const native =
          nativeIdFromEvents(events) ??
          (await this.deps.readNativeIdFromWorkerLog(
            this.deps.store.directory(),
            session.record.id,
          ));
        if (native) session.record.nativeSessionId = native;
      }
    }
    const occupied = this.deps.claimDirectCheckout(session);
    if (occupied) return { ok: false, detail: occupied };
    const recreated = await this.ensureWorkdir(session);
    // EPIC-P29: ein frisch wiederangelegter Worktree hat die deklarierten
    // Dateien/Schritte nicht — Setup (gleicher, bereits genehmigter Hash)
    // läuft erneut, bevor der Agent etwas sieht.
    if (recreated && session.workspace) {
      const reprepared = await this.reprepareWorkspace(session, actor);
      if (!reprepared.ok) return reprepared;
    }
    const converted = this.deps.withAttachments(session, {
      text: await this.promptWithSkill(session, input.text, {
        resumed: Boolean(session.record.nativeSessionId),
      }),
      attachments: input.attachments,
    });
    const text = converted.text;
    await this.deps.setStatus(session, "working");
    const native = session.record.nativeSessionId;
    if (!native) {
      await this.deps.emitSystem(session, "session.resume_without_native_id", {
        detail: "Provider-Session unbekannt, der Prompt startet einen neuen Lauf",
      });
    }
    try {
      const handle = await this.deps.rules.deliver(session, text, (prompt) => {
        // Unmittelbar vor dem Adapter-Aufruf wiederholt — davor liegen awaits (Regeln, Status, Meldung).
        const refused = locked();
        if (refused) throw new Error(refused);
        return session.adapter.start(
        {
          adapter: session.record.adapter,
          project: session.record.project,
          prompt,
          ...(converted.attachments
            ? { attachments: converted.attachments }
            : {}),
          ...(session.record.model ? { model: session.record.model } : {}),
          args: {
            ...(session.record.permissionMode
              ? { permissionMode: session.record.permissionMode }
              : {}),
            ...(session.record.effort ? { effort: session.record.effort } : {}),
            ...(session.skillName && !session.skillByHub ? { skill: session.skillName } : {}),
            ...(native ? { resumeSessionId: native } : {}),
            // ADR-0155 §2: der Einmal-Prozess — `record.model` oben bleibt die dauerhafte Wahl.
            ...(turnModel !== undefined ? { turnModel, oneTurn: true } : {}),
          },
        },
        this.deps.makeContext(session),
        );
      }, { fresh: !native });
      if (
        this.deps.isShuttingDown() ||
        continuationSignal.aborted ||
        continuationSignal !== session.abort.signal
      )
        return { ok: false, detail: "Fortsetzung wurde beendet." };
      session.handle = handle;
      await this.deps.emitSystem(session, "session.continued", {
        actor: actor ?? null,
        nativeSessionId: native,
      });
      return { ok: true };
    } catch (err) {
      if (
        this.deps.isShuttingDown() ||
        continuationSignal.aborted ||
        continuationSignal !== session.abort.signal
      )
        return { ok: false, detail: "Fortsetzung wurde beendet." };
      await this.deps.setStatus(session, "error");
      await this.deps.emitSystem(session, "session.start_failed", {
        error: err instanceof Error ? err.message : String(err),
      });
      return {
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
