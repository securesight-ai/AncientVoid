import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import type { SessionRecord, SessionSpec, Ack, PendingOperation, WorkspaceManifest, MainSyncSettings, MainSyncApplyResult, MainSyncCheckResult, WorkspaceStatus } from "@ancientvoid/contracts";
import { isCompactionCommand, actorKind, emptyMetricCounters, metricsState, DEFAULT_HOST_ID, RESUME_SCHEMA_VERSION, SessionSpec as SessionSpecSchema, isLoopAdapter } from "@ancientvoid/contracts";
import { type LiveSession, type SessionCreateOptions, originFromPrompt, sessionTitle, readSkillName, limitFailureInEvents, limitWindow } from "../domain/session-state.ts";
import { SessionRuntime } from "./session-runtime.ts";
import type { SessionsOptions } from "./sessions-options.ts";
import type { MainSyncKandidat, WorktreeBasis } from "./workspace-ports.ts";
import { SessionWorkplace } from "./session-workplace.ts";
import { SessionMainSync } from "./session-main-sync.ts";
import { SessionMirror } from "./session-mirror.ts";

function defaultModelOf(registered: { config?: Readonly<Record<string, unknown>> }): string | null {
  const model = registered.config?.model;
  return typeof model === "string" && model.length > 0 ? model : null;
}

/** Creation, workspace setup, mirror management and archival — W-Logik in UCs (T112.49). */
export abstract class SessionWorkspaceBase extends SessionRuntime {
  protected readonly workplaceUC: SessionWorkplace;
  protected readonly mainSyncUC: SessionMainSync;
  protected readonly mirrorUC: SessionMirror;

  constructor(opts: SessionsOptions) {
    super(opts);
    this.workplaceUC = new SessionWorkplace({
      live: this.live,
      store: this.store,
      worktrees: this.worktrees,
      workspaces: this.workspaces,
      workspaceServices: this.workspaceServices,
      manifestApprovals: this.manifestApprovals,
      checkoutLeases: this.checkoutLeases,
      approvals: this.approvals,
      workspaceApprovals: this.workspaceApprovals,
      collaborators: this.collaborators,
      operationStore: this.operationStore,
      logger: this.logger,
      pathExists: (path) => existsSync(path),
      get: (sessionId) => this.get(sessionId),
      emitSystem: (session, kind, payload) => this.emitSystem(session, kind, payload),
      setStatus: (session, status) => this.setStatus(session, status),
      workdirOf: (sessionId) => this.workdirOf(sessionId),
      openStopped: (sessionId) => this.openStopped(sessionId),
      launchAdapter: (session, startSpec) => this.launchAdapter(session, startSpec),
    });
    this.mainSyncUC = new SessionMainSync({
      live: this.live,
      store: this.store,
      collaborators: this.collaborators,
      mainSyncSettings: this.mainSyncSettings,
      emitSystem: (session, kind, payload) => this.emitSystem(session, kind, payload),
    });
    this.mirrorUC = new SessionMirror({
      live: this.live,
      store: this.store,
      collaborators: this.collaborators,
      mirrorDataDir: this.mirrorDataDir,
      logger: this.logger,
      createId: () => randomUUID(),
      get: (sessionId) => this.get(sessionId),
      persist: (record) => this.persist(record),
      emitSystem: (session, kind, payload) => this.emitSystem(session, kind, payload),
      emitEvents: (session, events) => this.emitEvents(session, events),
    });
  }

  protected abstract chainWork<T>(sessionId: string, work: () => Promise<T>): Promise<T>;

  protected setMetaImpl(sessionId: string, meta: { title?: string | null; pinned?: boolean }): Promise<SessionRecord> {
    return this.chainWork(sessionId, async () => {
      const live = this.live.get(sessionId) ?? this.openStopped(sessionId);
      const record = live?.record ?? this.require(sessionId);
      if (meta.title !== undefined) {
        record.title = meta.title?.trim() ? meta.title.trim().slice(0, 80) : null;
        record.titleSource = record.title ? "manual" : "auto";
        record.focus = record.title ? { text: record.title, source: "manual", setAt: new Date().toISOString() } : null;
        if (live) await this.emitSystem(live, "session.focus", { focus: record.focus });
      }
      if (meta.pinned !== undefined) record.pinned = meta.pinned;
      this.persist(record);
      return record;
    });
  }

  async suggestFocus(sessionId: string, actor?: string): Promise<SessionRecord> {
    if (actorKind(actor) !== "human" && actorKind(actor) !== "fleet") throw new Error("Nur Menschen dürfen einen Fokus vorschlagen lassen.");
    const original = this.require(sessionId);
    const currentFocus = JSON.stringify(original.focus ?? null);
    const title = await this.requestFocusTitle(sessionId);
    if (!title) throw new Error("Kein Fokusvorschlag verfügbar");
    return this.chainWork(sessionId, async () => {
      const live = this.live.get(sessionId) ?? this.openStopped(sessionId);
      const record = live?.record ?? this.require(sessionId);
      if (JSON.stringify(record.focus ?? null) !== currentFocus) throw new Error("Der Fokus wurde während der Anfrage geändert.");
      record.focus = { text: title, source: "model", setAt: new Date().toISOString() };
      if (live) await this.emitSystem(live, "session.focus", { focus: record.focus });
      this.persist(record);
      return record;
    });
  }

  protected setArchivedImpl(sessionId: string, archived: boolean): SessionRecord {
    const live = this.live.get(sessionId);
    const record = live?.record ?? this.require(sessionId);
    record.archived = archived;
    record.updatedAt = new Date().toISOString();
    this.persist(record);
    return record;
  }

  /** ADR-0076 Nachtrag (Limit-Wiederaufnahme): ausdrückliche Nutzer-Option —
   * diese Session nach einem Kontingent-/Rate-Limit-Fenster automatisch
   * fortsetzen. Nur Menschen/Fleet (kein Agent hält sich so selbst am
   * Laufen, ADR-0076: „Kein HTTP-Agent kann … automatisches Resume
   * erzwingen"). Einschalten an einer fehlgeschlagenen Session überführt
   * den Limit-Fehler in die sichtbare Wiederaufnahme-Wartestellung. */
  protected async setAutoResumeOnLimitImpl(sessionId: string, on: boolean, actor?: string): Promise<SessionRecord> {
    if (actorKind(actor) !== "human" && actorKind(actor) !== "fleet") throw new Error("Nur Menschen dürfen die Limit-Wiederaufnahme schalten.");
    const session = this.live.get(sessionId);
    const record = session?.record ?? this.require(sessionId);
    record.autoResumeOnLimit = on;
    record.updatedAt = new Date().toISOString();
    this.persist(record);
    if (!on || !session || record.status !== "error") return record;
    const events = await this.store.replay(sessionId);
    if (!limitFailureInEvents(events, Date.now())) return record;
    await this.setStatus(session, "interrupted");
    const blockedUntil = limitWindow(events, Date.now()).blockedUntil;
    await this.emitSystem(session, "session.interrupted", {
      kind: "session.interrupted", reason: "provider_limit", since: new Date().toISOString(),
      lastTurnId: null, autoResumeEligible: true, limit: true, ...(blockedUntil !== undefined ? { resumesAt: blockedUntil } : {}),
    });
    this.recovery.schedule(session);
    return this.live.get(sessionId)?.record ?? record;
  }

  /**
   * EPIC-P14: archive a session and free its worktree when that loses nothing.
   * The flag is persisted first and never depends on the cleanup. The worktree
   * stays (and the session says why) while a turn runs, while a long-lived
   * worker has it as cwd, or when it holds work (BUG-0027: `hasWork`).
   */
  protected archiveImpl(sessionId: string, archived: boolean, actor?: string): Promise<SessionRecord> {
    return this.chainWork(sessionId, () => this.archiveNow(sessionId, archived, actor));
  }

  private async archiveNow(sessionId: string, archived: boolean, actor?: string): Promise<SessionRecord> {
    await this.interruption.settled(sessionId);
    let servicesAlreadyStopped = false;
    if (archived && this.get(sessionId)?.status === "interrupted") {
      this.openStopped(sessionId);
      await this.stop(sessionId, actor);
      servicesAlreadyStopped = true;
    }
    const record = this.setArchivedImpl(sessionId, archived);
    if (archived) {
      this.checkoutLeases.release(sessionId); // ADR-0057: das direkte Projekt selbst bleibt unangetastet
      // EPIC-P29 T29.5/T29.7 (ADR-0051 §3): eigene Services beenden — auch
      // adoptierte einer BEENDETEN Session ohne Live-Sitzung (Hard-Kill nach
      // Zugende; ohne diesen Zweig überlebte der Dienst die Archivierung —
      // E2E workspace-runtime deckt den Fall). Dann genehmigter Teardown
      // (idempotent — genau einmal), DANACH die P14-Prüfungen. Teardown-
      // Fehler ⇒ Worktree bleibt mit Grund.
      const live = this.live.get(sessionId);
      const servicesRunning = this.workspaceServices.list(sessionId).some((row) => row.state === "starting" || row.state === "ready" || row.state === "probing");
      if (live && !servicesAlreadyStopped) {
        await this.workspaceServices
          .stopAll(sessionId, (kind, payload) => this.emitSystem(live, kind, payload))
          .catch((err) => this.logger.warn("service stop on archive failed", { sessionId, err: err instanceof Error ? err.message : String(err) }));
      } else if (!live && servicesRunning) {
        // ohne Live-Sitzung: trotzdem beenden — ohne Events, der Zustand
        // steht in den Service-Zeilen (die K7-Projektion liest die DB-Zeilen).
        await this.workspaceServices.stopAll(sessionId, async () => undefined).catch((err) =>
          this.logger.warn("service stop on archive failed", { sessionId, err: err instanceof Error ? err.message : String(err) }),
        );
      }
      const teardown = await this.teardownWorkspaceOnce(sessionId, actor);
      if (teardown === "failed") return record;
      await this.tidyWorktree(sessionId);
      const folded = live?.workspace ?? (live ? this.collaborators.workspace.foldWorkspaceState(await this.store.replay(sessionId)) : null);
      if (live && folded && this.worktrees && !existsSync(this.worktrees.pathFor(sessionId))) {
        await this.emitSystem(live, "workspace.archived", { manifestHash: folded.manifestHash ?? null });
      }
    }
    return record;
  }

  protected teardownWorkspaceOnce(sessionId: string, actor?: string): Promise<"none" | "ok" | "failed"> {
    return this.workplaceUC.teardownWorkspaceOnce(sessionId, actor);
  }

  private tidyWorktree(sessionId: string): Promise<void> {
    return this.workplaceUC.tidyWorktree(sessionId);
  }

  /**
   * T2.8 (EPIC-P2 §2 "Audit-Trail: jede Handy-Aktion als Event im
   * Session-JSONL (wer-wann-was)"): `actor` is the calling device's own
   * token label (identify()d by the route, never the raw token) —
   * threaded through into the relevant system events below so a
   * session's own tail answers "wer" without cross-referencing the
   * approvals table or server logs. `undefined` (every pre-T2.8 call
   * site, every test) renders as `actor: null` — "no caller identity
   * available", not "system" or a guess.
   */
  protected async createImpl(spec: unknown, actor?: string, options: SessionCreateOptions = {}): Promise<SessionRecord> {
    const requested = SessionSpecSchema.parse(spec);
    // EPIC-P97: before anything is stored or started.
    const held = options.allowSecrets ? null : this.secretHold(requested.prompt);
    if (held) throw held;
    if (requested.mirrorNativeSessionId) return this.createMirror(requested, actor);
    const registered = this.registry.require(requested.adapter);
    if (requested.prompt && isCompactionCommand(requested.prompt)) {
      if (!registered.capabilities.commands?.some((command) => command.name === "/compact" && command.scope !== "steer")) {
        throw new Error(`${requested.adapter}: /compact ist beim Sessionstart nicht verfügbar`);
      }
      if (requested.attachments?.length) throw new Error("/compact nimmt keine Anhänge an");
    }
    // ADR-0033: an explicit mode wins; otherwise the hub default, but only where the adapter has that mode.
    const asked = (requested.args as { permissionMode?: unknown } | undefined)?.permissionMode;
    const permissionMode =
      typeof asked === "string" && asked
        ? asked
        : this.defaultPermissionMode && registered.capabilities.features.permissionModes.includes(this.defaultPermissionMode)
          ? this.defaultPermissionMode
          : null;
    const parsed = permissionMode ? { ...requested, args: { ...requested.args, permissionMode } } : requested;
    const refused = this.collaborators.harness.refuseSpec(registered.capabilities.features, parsed.adapter, parsed);
    if (refused) throw new Error(refused);
    const adoptsInPlace = parsed.adoptNativeSessionId !== undefined && parsed.adoptFork !== true;
    // ADR-0057: Arbeitsort-Wahl vor Spawn prüfen — nicht unterstützte Kombinationen scheitern hier, nicht mitten im Start.
    const id = randomUUID();
    const place = await this.resolveWorkplace(id, parsed, { workInProject: options.workInProject === true, adoptsInPlace });
    const now = new Date().toISOString();
    const record: SessionRecord = {
      id,
      adapter: parsed.adapter,
      project: parsed.project,
      worktreeSha: null,
      workspaceMode: place.mode,
      workspaceBaseline: place.baseline,
      // 2026-10-26: a session without an explicit model still shows WHICH
      // model runs — the registration's configured default (e.g. pi → the
      // gpubox qwen) fills the record; without any default it stays null and
      // the UI honestly says "Standardmodell" instead of guessing.
      model: parsed.model ?? defaultModelOf(registered) ?? null,
      permissionMode,
      status: "starting",
      createdAt: now,
      budgetUsd: parsed.budgetUsd ?? null,
      adapterVersion: registered.adapter.version,
      lastSeq: 0,
      costUsd: 0,
      updatedAt: now,
      tokensEst: 0,
      metrics: metricsState(emptyMetricCounters()),
      lastActivity: null,
      pinned: false,
      autoResumeOnLimit: false,
      parkReason: null,
      controlMode: "managed",
      harness: "cli",
      hostId: DEFAULT_HOST_ID,
      // Adoption (ADR-0011): a hub-adopted external run keeps its native id —
      // the first prompt resumes it instead of starting a fresh run.
      nativeSessionId: parsed.adoptNativeSessionId ?? null,
      resumeVersion: RESUME_SCHEMA_VERSION,
      logOffset: null,
      parentSessionId: null,
      observedAt: null,
      fork: parsed.adoptNativeSessionId !== undefined && parsed.adoptFork === true,
      inputRevision: 0,
      writerClient: null,
      writerLeaseUntil: null,
      archived: false,
      title: options.naming ? options.naming.title : parsed.prompt ? sessionTitle(parsed.prompt) : parsed.title ?? null,
      titleSource: "auto",
      originIntent: options.naming ? options.naming.originIntent ?? null : originFromPrompt(parsed.prompt ?? parsed.title ?? ""),
      focus: options.naming?.focus ?? null,
      handoverFrom: options.naming?.handoverFrom ?? null,
      persistentWorker: false,
    };
    await this.store.initSession(record.id);
    this.persist(record);

    const session: LiveSession = {
      record,
      adapter: registered.adapter,
      handle: null,
      activities: new Map(),
      abort: new AbortController(),
      subscribers: new Set(),
      workdir: record.project,
      worktreeIsolated: false,
      budgetWarned: false,
      ...(parsed.prompt ? { titlePrompt: parsed.prompt } : {}),
      ...(options.naming ? { aiTitleTried: true } : {}),
    };
    this.live.set(record.id, session);

    // T2.1: attempt real worktree isolation before anything else touches
    // the filesystem. A non-git `project` (dummy-adapter tests, or a
    // genuinely non-git project directory) is a real, honest fallback —
    // not an error — surfaced as its own system event rather than silently
    // running unisolated (AGENTS.md Regel 6).
    // EPIC-P19: ein Loop arbeitet im Projekt des Loop-Systems selbst, eine Hub-Kopie davon wäre die falsche Stelle.
    // ADR-0041: die Übernahme der Originalsession (ohne Kopie) läuft dort weiter, wo sie entstand — omp bricht
    // `session/load` aus einem anderen Verzeichnis ab, und die Session gehört ohnehin diesem Projekt.
    let worktreeCreated: { path: string; baseSha: string; base: WorktreeBasis } | null = null;
    if (this.worktrees && place.mode === "worktree" && !isLoopAdapter(record.adapter)) {
      try {
        const created = await this.worktrees.create(record.id, record.project, {
          mainSync: this.mainSyncSettings?.(record.project),
        });
        if (created) {
          worktreeCreated = created;
          session.workdir = created.path;
          session.worktreeIsolated = true;
          record.worktreeSha = created.baseSha;
          this.persist(record);
          await this.emitMainSyncBaseEvent(session, created.base);
        }
      } catch (err) {
        await this.emitSystem(session, "session.worktree_failed", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    if (!session.worktreeIsolated) {
      // ADR-0057: der tatsächliche Arbeitsort steht im Record — auch beim sichtbaren Fallback (kein Git / Worktree-Fehler).
      record.workspaceMode = "direct";
      this.persist(record);
      await this.emitSystem(session, "session.no_worktree_isolation", {
        reason: place.explicitDirect ? "Projekt direkt gewählt" : options.workInProject ? "factory driver works in its own project" : isLoopAdapter(record.adapter) ? "loop works in its own project" : adoptsInPlace ? "adopted session continues in its own project" : this.worktrees ? "project is not a git repo" : "worktree isolation not configured",
      });
    }

    const skillName = readSkillName(parsed.args);
    let startSpec = parsed;
    if (parsed.adoptNativeSessionId) {
      // Adoption: the first start resumes the adopted native session; the
      // adapter's own args schema (opencode/claude: resumeSessionId) picks
      // it up and turns the prompt into a continuation. BUG-0039: the hub
      // never had this history — importHistory tells the adapter to emit
      // the load replay instead of discarding it (BUG-0036 is recovery's
      // silence, not adoption's).
      startSpec = { ...startSpec, args: { ...startSpec.args, resumeSessionId: parsed.adoptNativeSessionId, importHistory: true, ...(parsed.adoptFork ? { forkSession: true } : {}) } };
    }
    if (skillName) {
      session.skillName = skillName;
      const chain = await this.collaborators.skills.resolveSkillChain(parsed.project, skillName);
      if (chain) {
        // ADR-0100: nativeSkills-Adapter expandieren die Kette selbst — der
        // Hub liefert sie in diesem Lauf nie selbst nach.
        const hubInjects = registered.capabilities.nativeSkills !== true && !(parsed.prompt && isCompactionCommand(parsed.prompt));
        startSpec = {
          ...parsed,
          ...(parsed.prompt !== undefined && hubInjects ? { prompt: this.collaborators.skills.withSkillChain(parsed.prompt, chain.block) } : {}),
          args: { ...parsed.args, skillChain: chain.names },
        };
        if (parsed.prompt !== undefined && hubInjects) session.skillChainInjected = true;
        await this.emitEvents(session, [
          {
            type: "system",
            summary: `Skills ${chain.names.join(" → ")}`,
            payload: { kind: "session.skill_chain", names: chain.names },
          },
        ]);
      }
    }
    await this.emitSystem(session, "session.created", {
      adapter: record.adapter,
      adapterVersion: record.adapterVersion,
      project: record.project,
      workdir: session.workdir,
      workspaceMode: record.workspaceMode,
      model: record.model,
      budgetUsd: record.budgetUsd,
      originIntent: record.originIntent,
      focus: record.focus,
      handoverFrom: record.handoverFrom,
      // T1.5-10/AC-P1.5-12: whatever skill/agent was requested must stay
      // traceable in the tail — nobody should have to guess afterwards
      // what a session was actually started with. skillChain is names
      // only; the skill bodies ride in the prompt, not this event.
      args: startSpec.args ?? null,
      actor: actor ?? null,
    });
    if (parsed.prompt || parsed.attachments?.length) await this.emitPrompt(session, parsed.prompt ?? "", actor, parsed.attachments);
    if (startSpec.attachments?.length) {
      const converted = this.withAttachments(session, { text: startSpec.prompt ?? "", attachments: startSpec.attachments });
      startSpec = { ...startSpec, prompt: converted.text, ...(converted.attachments ? { attachments: converted.attachments } : { attachments: undefined }) };
    }
    if (startSpec.prompt !== undefined) startSpec = { ...startSpec, prompt: this.withAccessHint(session, parsed.prompt ?? "", startSpec.prompt) };
    // EPIC-P29 T29.3 (ADR-0051 §3): bei einem Manifest an der Basis-SHA
    // läuft Freigabe + Include + Setup VOR dem Agenten — der Agent startet
    // nie in einem unvorbereiteten Workspace (AC-P29-3). Ohne Manifest
    // bleibt exakt der alte T2.1-Pfad (Migrationsregel, ADR-0051 §7).
    if (worktreeCreated) {
      const ready = await this.gateWorkspace(session, worktreeCreated.baseSha, startSpec, actor);
      if (!ready) return { ...record }; // wartet auf Freigabe oder ist fehlerhaft
    }
    await this.launchAdapter(session, startSpec);
    return { ...record };
  }

  /**
   * ADR-0057 §3: Arbeitsort einer neuen Session festlegen und absichern, bevor
   * irgendetwas gestartet wird. Direkt gewählt (explizit) heißt: kanonischer
   * Checkout, Schreib-Lease, Dirty-Bestätigung, Baseline. Alles andere
   * (Standard, Loop, Factory, Übernahme) behält sein bisheriges Verhalten.
   */
  private resolveWorkplace(
    sessionId: string,
    spec: SessionSpec,
    ctx: { workInProject: boolean; adoptsInPlace: boolean },
  ): Promise<{ mode: "worktree" | "direct"; baseline: SessionRecord["workspaceBaseline"]; explicitDirect: boolean }> {
    return this.workplaceUC.resolveWorkplace(sessionId, spec, ctx);
  }

  private holdsCheckout(sessionId: string): boolean {
    return this.workplaceUC.holdsCheckout(sessionId);
  }

  protected claimDirectCheckout(session: LiveSession): string | null {
    return this.workplaceUC.claimDirectCheckout(session);
  }

  workplacePreview(project: string): Promise<{
    checkoutId: string;
    isGit: boolean;
    worktreePossible: boolean;
    branch: string | null;
    head: string | null;
    dirty: string[];
    dirtyTruncated: boolean;
    heldBy: string | null;
    holders: string[];
  }> {
    return this.workplaceUC.workplacePreview(project);
  }

  workplaceStatus(sessionId: string): Promise<{
    mode: SessionRecord["workspaceMode"];
    baseline: SessionRecord["workspaceBaseline"];
    path: string;
    drift: { headMoved: boolean; branchChanged: boolean; head: string | null; branch: string | null } | null;
    leaseGeneration: number | null;
  } | undefined> {
    return this.workplaceUC.workplaceStatus(sessionId);
  }

  /** EPIC-P29: der Adapter-Start, aus create() extrahiert — auch die
   * Freigabe-Fortsetzung (resolveWorkspaceSetup) startet hier. */
  private async launchAdapter(session: LiveSession, startSpec: SessionSpec): Promise<void> {
    try {
      session.handle = await session.adapter.start(startSpec, this.makeContext(session));
      // BUG-0039/ADR-0098: a start without a turn opens idle — "working"
      // would lie (the PWA shows the loading state for a working session
      // with no events) and nothing could ever settle it back down.
      const startIdle = !startSpec.prompt?.trim() && !startSpec.attachments?.length &&
        (startSpec.adoptNativeSessionId !== undefined || this.registry.get(session.record.adapter)?.capabilities.promptlessStartIdle === true);
      await this.setStatus(session, startIdle ? "idle" : "working");
      await this.emitSystem(session, "session.started", {
        pid: session.handle.pid ?? null,
        capabilities: this.registry.get(session.record.adapter)?.capabilities,
      });
      this.metrics?.inc("sessions_started");
      this.logger.info("session started", {
        sessionId: session.record.id,
        adapter: session.record.adapter,
      });
    } catch (err) {
      await this.setStatus(session, "error");
      await this.emitSystem(session, "session.start_failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private gateWorkspace(
    session: LiveSession,
    baseSha: string,
    startSpec: SessionSpec,
    actor?: string,
  ): Promise<boolean> {
    return this.workplaceUC.gateWorkspace(session, baseSha, startSpec, actor);
  }

  protected runWorkspaceSetup(
    session: LiveSession,
    manifest: WorkspaceManifest,
    manifestHash: string,
    baseSha: string,
    actor: string | null,
    kind: "setup" | "retry",
  ): Promise<boolean> {
    return this.workplaceUC.runWorkspaceSetup(session, manifest, manifestHash, baseSha, actor, kind);
  }

  protected failWorkspace(
    session: LiveSession,
    manifestHash: string | null,
    baseSha: string,
    failure: { step: string; kind: string; exitCode?: number; detail?: string; logBlobRef: string | null },
  ): Promise<void> {
    return this.workplaceUC.failWorkspace(session, manifestHash, baseSha, failure);
  }

  resolveWorkspaceSetup(op: PendingOperation, decidedByLabel?: string): Promise<Ack> {
    return this.workplaceUC.resolveWorkspaceSetup(op, decidedByLabel);
  }

  retryWorkspaceSetup(sessionId: string, actor?: string): Promise<Ack> {
    return this.workplaceUC.retryWorkspaceSetup(sessionId, actor);
  }

  protected workspaceBlocked(session: LiveSession): string | null {
    return this.workplaceUC.workspaceBlocked(session);
  }

  private mainSyncTargets(sessionId: string): { session: LiveSession } | { error: string } {
    return this.mainSyncUC.mainSyncTargets(sessionId);
  }

  private mainSyncSessionWaiting(session: LiveSession): boolean {
    return this.mainSyncUC.mainSyncSessionWaiting(session);
  }

  mainSyncCandidates(): MainSyncKandidat[] {
    return this.mainSyncUC.candidates();
  }

  private mainSyncSettingsFor(project: string): Promise<MainSyncSettings> {
    return this.mainSyncUC.mainSyncSettingsFor(project);
  }

  private lastMainSyncAt(sessionId: string): Promise<string | null> {
    return this.mainSyncUC.lastMainSyncAt(sessionId);
  }

  mainSyncCheck(sessionId: string): Promise<MainSyncCheckResult> {
    return this.mainSyncUC.check(sessionId);
  }

  protected mainSyncApplyImpl(sessionId: string, opts: { skipFetch?: boolean; conflictStrategy?: "abort" | "favor-session" } = {}): Promise<MainSyncApplyResult> {
    return this.mainSyncUC.apply(sessionId, opts);
  }

  workspaceStatus(sessionId: string): Promise<WorkspaceStatus | null> {
    return this.workplaceUC.workspaceStatus(sessionId);
  }

  protected workspaceServiceImpl(sessionId: string, serviceId: string): { serviceId: string; state: string; port: number | null; pid: number | null } | null {
    return this.workplaceUC.workspaceService(sessionId, serviceId);
  }

  workspaceServiceLogs(sessionId: string, serviceId: string): Promise<{ serviceId: string; tail: string; truncated: boolean; updatedAt: string } | null> {
    return this.workplaceUC.workspaceServiceLogs(sessionId, serviceId);
  }

  private createMirror(parsed: { adapter: string; project: string; mirrorNativeSessionId?: string | undefined }, actor?: string): Promise<SessionRecord> {
    return this.mirrorUC.create(parsed, actor);
  }

  protected refreshMirrorImpl(sessionId: string): Promise<void> {
    return this.mirrorUC.refresh(sessionId);
  }

  applyToProject(
    sessionId: string,
    actor?: string,
  ): Promise<{ ok: true; into: string; commit: string; files: number } | { ok: false; detail: string }> {
    return this.workplaceUC.applyToProject(sessionId, actor);
  }

  /**
   * Delete a session for good — events, snapshot, worktree and row.
   * An archived run may still have a worker, so stop it before deleting.
   * Uncommitted agent work in a kept worktree goes with it.
   */
  protected deleteImpl(sessionId: string, actor?: string): Promise<Ack> {
    return this.chainWork(sessionId, () => this.deleteNow(sessionId, actor));
  }

  private async deleteNow(sessionId: string, actor?: string): Promise<Ack> {
    await this.interruption.settled(sessionId);
    const record = this.get(sessionId);
    if (!record) return { ok: true };
    const live = this.live.get(sessionId);
    if (live && record.status === "stopping") return { ok: false, detail: "Die Session wird gerade gestoppt. Bitte danach erneut löschen." };
    if (live && record.status !== "error" && record.status !== "stopped" && record.status !== "parked") {
      if (!record.archived) return { ok: false, detail: "Die Session läuft noch — erst stoppen, dann löschen." };
      const stopped = await this.stop(sessionId, actor);
      if (!stopped.ok) return stopped;
    }
    live?.abort.abort();
    // EPIC-P29: Services gehören zur Session — auch beim Löschen werden nur
    // nachweisbar eigene Prozesse beendet, dann erst der Worktree entfernt.
    try {
      await this.workspaceServices.stopAll(sessionId, (kind, payload) => (live ? this.emitSystem(live, kind, payload) : Promise.resolve()));
      // BUG-0246: auch ohne worktreeSha aufräumen, falls der Ordner noch liegt;
      // remove ist resilient gegen tote/fehlende Projekt-Repos.
      if (this.worktrees && (record.worktreeSha !== null || existsSync(this.worktrees.pathFor(sessionId)))) {
        await this.worktrees.remove(sessionId, record.project);
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      this.logger.warn("workspace cleanup on delete failed", { sessionId, err: detail });
      return { ok: false, detail: `Workspace konnte nicht aufgeräumt werden: ${detail}` };
    }
    this.checkoutLeases.release(sessionId);
    await this.store.destroySession(sessionId);
    this.live.delete(sessionId);
    for (const item of this.queue.list(sessionId)) this.uncertainQueue.delete(item.id);
    this.queue.clear(sessionId);
    // T17.4: no attempt can settle for a deleted session — its reserved
    // input ids would leak into the map forever.
    this.inFlightInputs.delete(sessionId);
    // EPIC-P29 / BUG-0246: alle session-gebundenen Zeilen und Dateien mitnehmen.
    this.purgeSessionSidecars(sessionId);
    await this.purgeSessionFiles(sessionId);
    this.db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
    this.metrics?.inc("sessions_deleted");
    this.logger.info("session deleted", { sessionId, adapter: record.adapter });
    return { ok: true };
  }

  /** SQLite-Zeilen, die sonst nach dem Löschen als Orphans wachsen. */
  private purgeSessionSidecars(sessionId: string): void {
    // SQL table names must come from this fixed allowlist. Bind the session id separately.
    for (const table of [
      "workspace_services",
      "workspace_operations",
      "notifications",
      "drafts",
      "session_inputs",
      "approvals",
      "operations",
      "turn_metrics",
      "session_stat_facts",
      "gate_wait_facts",
      "tool_stat_facts",
      "recovery_facts",
      "checkout_tenants",
    ] as const) {
      this.db.prepare(`DELETE FROM ${table} WHERE session_id = ?`).run(sessionId);
    }
  }

  /** Worker-Logs und MCP-Bridge-Dateien der Session unter dem Datadir. */
  private async purgeSessionFiles(sessionId: string): Promise<void> {
    const root = this.store.directory();
    const workers = join(root, "workers");
    const bridges = join(root, "bridges");
    try {
      for (const name of await readdir(workers)) {
        if (name === `ancientvoid-${sessionId}.log` || name.startsWith(`ancientvoid-${sessionId}.`)) {
          await rm(join(workers, name), { force: true }).catch(() => undefined);
        }
      }
    } catch {
      /* workers-Dir fehlt — nichts zu tun */
    }
    await rm(join(bridges, `${sessionId}.mcp.json`), { force: true }).catch(() => undefined);
  }

  /** ADR-0009: fire-and-forget, best-effort. A throwing/rejecting sink
   * must never affect the (already-returned) stop() result — errors are
   * caught per-sink and surfaced as a real system event instead of a
   * silent drop (AGENTS.md Regel 6 "fail loud"). */
  protected dispatchDigest(session: LiveSession): void {
    if (this.reportingSinks.length === 0 || !this.sessionSummary) return;
    // A resume may begin while the journal flushes; the digest belongs to this boundary.
    const record = { ...session.record };
    const summarize = this.sessionSummary;
    void (async () => {
      await this.store.flush(record.id);
      const events = (await this.store.replay(record.id)).filter(e => e.seq <= record.lastSeq);
      const summary = summarize(record, events);
      for (const sink of this.reportingSinks) {
        try {
          await sink(summary);
        } catch (err) {
          await this.emitSystem(session, "session.digest_sink_failed", {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    })();
  }
}
