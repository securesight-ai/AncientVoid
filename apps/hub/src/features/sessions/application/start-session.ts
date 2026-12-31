/**
 * EPIC-P112 T112.50 — Gruppe L (Start), ohne extends.
 */
import type {
  Ack,
  AdapterContext,
  EmittedEvent,
  HubLogger,
  HubMetrics,
  MainSyncSettings,
  PromptAttachment,
  SessionRecord,
  SessionSpec,
  SessionStatus,
} from "@ancientvoid/contracts";
import { isCompactionCommand, emptyMetricCounters, metricsState, DEFAULT_HOST_ID, RESUME_SCHEMA_VERSION, SessionSpec as SessionSpecSchema, isLoopAdapter } from "@ancientvoid/contracts";
import { type LiveSession, type SessionCreateOptions, originFromPrompt, sessionTitle, readSkillName } from "../domain/session-state.ts";
import { createLeadStand } from "../domain/session-links.ts";
import type { LeadGuard, LeadGuardContext } from "./lead-guard.ts";
import { refuseEffort } from "./effort-catalog.ts";
import { internalArgsRefusal } from "../domain/technical-target.ts";
import type { AdapterPort, EventLog, GeheimnisGehalten, SessionCollaborators } from "./ports.ts";
import type { CheckoutLeases, Workplace, WorktreeBasis } from "./workspace-ports.ts";
import type { SessionRules } from "./session-rules.ts";
import type { EngineHold } from "./engine-hold.ts";

function defaultModelOf(registered: { config?: Readonly<Record<string, unknown>> }): string | null {
  const model = registered.config?.model;
  return typeof model === "string" && model.length > 0 ? model : null;
}

export interface SessionStartDeps {
  live: Map<string, LiveSession>;
  store: EventLog;
  registry: AdapterPort;
  worktrees: Workplace | undefined;
  checkoutLeases: CheckoutLeases;
  collaborators: SessionCollaborators;
  logger: HubLogger;
  metrics: HubMetrics | undefined;
  mainSyncSettings: ((projectPath: string) => MainSyncSettings) | undefined;
  defaultPermissionMode: string | null;
  persist: (record: SessionRecord) => void;
  emitSystem: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
  setStatus: (session: LiveSession, status: SessionStatus) => Promise<void>;
  secretHold: (prompt: string | null | undefined) => GeheimnisGehalten | null;
  createMirror: (parsed: { adapter: string; project: string; mirrorNativeSessionId?: string | undefined }, actor?: string) => Promise<SessionRecord>;
  resolveWorkplace: (sessionId: string, spec: SessionSpec, ctx: { workInProject: boolean; adoptsInPlace: boolean; deferCheckout?: boolean }) => Promise<{ mode: "worktree" | "direct"; baseline: SessionRecord["workspaceBaseline"]; explicitDirect: boolean }>;
  gateWorkspace: (session: LiveSession, baseSha: string, startSpec: SessionSpec, actor?: string) => Promise<boolean>;
  emitPrompt: (session: LiveSession, text: string, actor?: string, attachments?: readonly PromptAttachment[]) => Promise<void>;
  emitEvents: (session: LiveSession, events: EmittedEvent[]) => Promise<void>;
  withAttachments: <T extends { text: string; attachments?: PromptAttachment[] | undefined }>(session: LiveSession, input: T) => T;
  withAccessHint: (session: LiveSession, original: string, prompt: string) => string;
  rules: SessionRules;
  emitMainSyncBaseEvent: (session: LiveSession, base: WorktreeBasis) => Promise<void>;
  makeContext: (session: LiveSession) => AdapterContext;
  createId: () => string;
  engineHold: EngineHold | undefined; // ADR-0199
  lead: LeadGuard; // EPIC-P117 T117.14: der Führungswächter (ADR-0155 §4) — unmittelbar vor `adapter.start`
}

export class SessionStart {
  private readonly deps: SessionStartDeps;
  constructor(deps: SessionStartDeps) { this.deps = deps; }

  async create(spec: unknown, actor?: string, options: SessionCreateOptions = {}): Promise<SessionRecord> {
    const requested = SessionSpecSchema.parse(spec);
    // EPIC-P97: before anything is stored or started.
    const held = options.allowSecrets ? null : this.deps.secretHold(requested.prompt);
    if (held) throw held;
    if (requested.mirrorNativeSessionId) return this.deps.createMirror(requested, actor);
    const registered = this.deps.registry.require(requested.adapter);
    // ADR-0155 §3: `args.turnModel`/`args.oneTurn`/`args.secondOpinion` setzt nur der Hub — nie ein Start von außen.
    // Ausnahme: der Hub selbst legt ein technisches Ziel an (T117.10) — dann gehört `args.secondOpinion` zu genau dessen Anfrage.
    const internal = internalArgsRefusal(requested.args, options.technical ? "secondOpinion" : undefined);
    if (internal) throw new Error(internal);
    if (options.technical && (requested.args?.secondOpinion as { requestId?: unknown } | undefined)?.requestId !== options.technical.requestId) {
      throw new Error("Ein technisches Ziel trägt genau die Anfrage, zu der es angelegt wird — args.secondOpinion und die Anfrage passen nicht zusammen.");
    }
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
        : this.deps.defaultPermissionMode && registered.capabilities.features.permissionModes.includes(this.deps.defaultPermissionMode)
          ? this.deps.defaultPermissionMode
          : null;
    const parsed = permissionMode ? { ...requested, args: { ...requested.args, permissionMode } } : requested;
    const refused = this.deps.collaborators.harness.refuseSpec(registered.capabilities.features, parsed.adapter, parsed);
    if (refused) throw new Error(refused);
    // ADR-0158: die Stufe gegen den Katalog des gewählten (oder des Standard-)Modells — vor jedem Spawn.
    const askedEffort = (parsed.args as { effort?: unknown } | undefined)?.effort;
    const effort = typeof askedEffort === "string" && askedEffort ? askedEffort : null;
    if (effort) {
      const notOffered = await refuseEffort(registered.adapter, parsed.model ?? defaultModelOf(registered) ?? null, effort);
      if (notOffered) throw new Error(notOffered);
    }
    const skillName = readSkillName(parsed.args);
    const requiredChain = options.requireSkill && skillName
      ? await this.deps.collaborators.skills.resolveSkillChain(parsed.project, skillName) : null;
    if (options.requireSkill && !requiredChain) throw new Error(`Projekt-Skill fehlt: ${skillName}`);
    const adoptsInPlace = parsed.adoptNativeSessionId !== undefined && parsed.adoptFork !== true;
    // ADR-0057: Arbeitsort-Wahl vor Spawn prüfen — nicht unterstützte Kombinationen scheitern hier, nicht mitten im Start.
    const id = this.deps.createId();
    // EPIC-P117 T117.14: ein vorbereitetes Ziel bekommt die Lease des Ordners erst beim Start (ADR-0155 §4, Schritt 5) — in Schritt 2 hält sie noch die Quelle.
    const prepared = options.lead !== undefined;
    const place = await this.deps.resolveWorkplace(id, parsed, { workInProject: options.workInProject === true, adoptsInPlace, deferCheckout: prepared });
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
      effort,
      status: prepared ? "stopped" : "starting",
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
      doneAt: null,
      doneBy: null,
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
    await this.deps.store.initSession(record.id);
    this.deps.persist(record);
    options.created?.(record.id);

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
      lead: createLeadStand(),
      // T117.10: frisch angelegt weiß der Hub, ob die Session technisch ist — kein Journallesen nötig.
      technical: options.technical !== undefined,
      ...(parsed.prompt ? { titlePrompt: parsed.prompt } : {}),
      ...(options.naming ? { aiTitleTried: true } : {}),
    };
    this.deps.live.set(record.id, session);

    // T2.1: attempt real worktree isolation before anything else touches
    // the filesystem. A non-git `project` (dummy-adapter tests, or a
    // genuinely non-git project directory) is a real, honest fallback —
    // not an error — surfaced as its own system event rather than silently
    // running unisolated (AGENTS.md Regel 6).
    // EPIC-P19: ein Loop arbeitet im Projekt des Loop-Systems selbst, eine Hub-Kopie davon wäre die falsche Stelle.
    // ADR-0041: die Übernahme der Originalsession (ohne Kopie) läuft dort weiter, wo sie entstand — omp bricht
    // `session/load` aus einem anderen Verzeichnis ab, und die Session gehört ohnehin diesem Projekt.
    let worktreeCreated: { path: string; baseSha: string; base: WorktreeBasis } | null = null;
    if (this.deps.worktrees && place.mode === "worktree" && !isLoopAdapter(record.adapter)) {
      try {
        const created = await this.deps.worktrees.create(record.id, record.project, {
          mainSync: this.deps.mainSyncSettings?.(record.project),
          base: parsed.worktreeBase,
        });
        if (created) {
          worktreeCreated = created;
          session.workdir = created.path;
          session.worktreeIsolated = true;
          record.worktreeSha = created.baseSha;
          this.deps.persist(record);
          await this.deps.emitMainSyncBaseEvent(session, created.base);
        }
      } catch (err) {
        await this.deps.emitSystem(session, "session.worktree_failed", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    if (!session.worktreeIsolated) {
      // ADR-0057: der tatsächliche Arbeitsort steht im Record — auch beim sichtbaren Fallback (kein Git / Worktree-Fehler).
      record.workspaceMode = "direct";
      this.deps.persist(record);
      await this.deps.emitSystem(session, "session.no_worktree_isolation", {
        reason: place.explicitDirect ? "Projekt direkt gewählt" : options.workInProject ? (options.technical ? "technisches Ziel ohne Arbeitsbaum (ADR-0155)" : "factory driver works in its own project") : isLoopAdapter(record.adapter) ? "loop works in its own project" : adoptsInPlace ? "adopted session continues in its own project" : this.deps.worktrees ? "project is not a git repo" : "worktree isolation not configured",
      });
    }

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
      const chain = requiredChain ?? await this.deps.collaborators.skills.resolveSkillChain(parsed.project, skillName);
      if (chain) {
        // ADR-0100: nativeSkills-Adapter expandieren die Kette selbst — der
        // Hub liefert sie in diesem Lauf nie selbst nach.
        session.skillByHub = registered.capabilities.nativeSkills === true && chain.agentsOnly === true;
        const hubInjects = (registered.capabilities.nativeSkills !== true || session.skillByHub) && !(parsed.prompt && isCompactionCommand(parsed.prompt));
        startSpec = {
          ...parsed,
          ...(parsed.prompt !== undefined && hubInjects ? { prompt: this.deps.collaborators.skills.withSkillChain(parsed.prompt, chain.block) } : {}),
          args: { ...parsed.args, skillChain: chain.names },
        };
        if (parsed.prompt !== undefined && hubInjects) session.skillChainInjected = true;
        await this.deps.emitEvents(session, [
          {
            type: "system",
            summary: `Skills ${chain.names.join(" → ")}`,
            payload: { kind: "session.skill_chain", names: chain.names },
          },
        ]);
      }
    }
    // ADR-0155 §3: das Merkmal einer technischen Session steht vorne — K5 ersetzt eine zu große Nutzlast
    // durch den Vorschauteil, und das Merkmal (T117.10) muss darin überleben.
    await this.deps.emitSystem(session, "session.created", {
      ...(options.technical ? { technical: options.technical.kind, requestId: options.technical.requestId } : {}),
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
      ...(options.lead ? { lead: options.lead } : {}),
    });
    // EPIC-P117 T117.14 (ADR-0155 §4, Schritt 2): ein Ziel des Führungswechsels ist nur vorbereitet — `session.created` trägt `lead`,
    // die Session bleibt `stopped` und lehnt Prompts ab. Der Wechsel startet sie in Schritt 5, nachdem die Quelle entschärft und die Führung verbucht ist.
    if (prepared) return { ...record };
    // Sonst schickt der Adapter `/<skill>`, und die CLI kennt den Befehl nicht.
    if (session.skillByHub) startSpec = { ...startSpec, args: { ...startSpec.args, skill: undefined } };
    if (parsed.prompt || parsed.attachments?.length) await this.deps.emitPrompt(session, parsed.prompt ?? "", actor, parsed.attachments);
    if (startSpec.attachments?.length) {
      const converted = this.deps.withAttachments(session, { text: startSpec.prompt ?? "", attachments: startSpec.attachments });
      startSpec = { ...startSpec, prompt: converted.text, ...(converted.attachments ? { attachments: converted.attachments } : { attachments: undefined }) };
    }
    if (startSpec.prompt !== undefined) startSpec = { ...startSpec, prompt: this.deps.withAccessHint(session, parsed.prompt ?? "", startSpec.prompt) };
    // EPIC-P29 T29.3 (ADR-0051 §3): bei einem Manifest an der Basis-SHA
    // läuft Freigabe + Include + Setup VOR dem Agenten — der Agent startet
    // nie in einem unvorbereiteten Workspace (AC-P29-3). Ohne Manifest
    // bleibt exakt der alte T2.1-Pfad (Migrationsregel, ADR-0051 §7).
    if (worktreeCreated) {
      const ready = await this.deps.gateWorkspace(session, worktreeCreated.baseSha, startSpec, actor);
      if (!ready) return { ...record }; // wartet auf Freigabe oder ist fehlerhaft
    }
    // ADR-0199: Mit einer Frage, während das Modell startet: Die Unterhaltung steht schon, ihr Agent beginnt danach. Ein Stopp bis dahin gilt.
    if (startSpec.prompt?.trim() && !options.technical && (await this.deps.engineHold?.starting(record.adapter))) {
      const { signal } = session.abort;
      await this.deps.emitSystem(session, "inference.slot_wait", { endpoint: record.model, inhaber: record.id, grund: "modell_startet" });
      void this.deps.engineHold!.settled().then(() => (signal.aborted ? undefined : this.launchAdapter(session, startSpec)));
      return { ...record };
    }
    await this.launchAdapter(session, startSpec);
    return { ...record };
  }

  /**
   * EPIC-P117 T117.14: der Ausgang wird gemeldet — `create` löst auch bei gescheitertem Start auf, ein
   * Wechsel darf erst nach gemeldetem Erfolg die Ankunft verbuchen. `leadLaunch` ist der Auftrag, dessen
   * Schritt 5 hier startet; sonst lehnt der Führungswächter ein gesperrtes Ziel laut ab.
   */
  async launchAdapter(session: LiveSession, startSpec: SessionSpec, options: LeadGuardContext = {}): Promise<Ack> {
    try {
      await this.deps.lead.guard(session);
      const start = (prompt?: string) => {
        const locked = this.deps.lead.refusal(session, options);
        if (locked) throw new Error(locked);
        return session.adapter.start(prompt === undefined ? startSpec : { ...startSpec, prompt }, this.deps.makeContext(session));
      };
      const beforeStart = session.record.status;
      session.handle = startSpec.prompt === undefined ? await start() : await this.deps.rules.deliver(session, startSpec.prompt, start);
      // BUG-0407: Stop, Park oder Archiv während `starting` traf noch keinen Handle —
      // der danach fertig werdende Start ist abgebrochen: sein Handle wird entsorgt,
      // Status und `session.started` bleiben beim bereits gesetzten Endzustand.
      if (session.abort.signal.aborted) {
        const handle = session.handle;
        session.handle = null;
        await session.adapter.stop(handle, this.deps.makeContext(session)).catch((err) =>
          this.deps.logger.warn("start aborted, handle not stopped", {
            sessionId: session.record.id,
            err: err instanceof Error ? err.message : String(err),
          }),
        );
        return { ok: false, detail: "Start wurde abgebrochen." };
      }
      // BUG-0039/ADR-0098: a start without a turn opens idle — "working"
      // would lie (the PWA shows the loading state for a working session
      // with no events) and nothing could ever settle it back down.
      const startIdle = !startSpec.prompt?.trim() && !startSpec.attachments?.length &&
        (startSpec.adoptNativeSessionId !== undefined || this.deps.registry.get(session.record.adapter)?.capabilities.promptlessStartIdle === true);
      // Manche Adapter melden die erste Freigabe oder das Zugende schon vor Rückgabe des Handles.
      if (session.record.status === beforeStart) await this.deps.setStatus(session, startIdle ? "idle" : "working");
      await this.deps.emitSystem(session, "session.started", {
        pid: session.handle.pid ?? null,
        capabilities: this.deps.registry.get(session.record.adapter)?.capabilities,
      });
      this.deps.metrics?.inc("sessions_started");
      this.deps.logger.info("session started", {
        sessionId: session.record.id,
        adapter: session.record.adapter,
      });
      return { ok: true };
    } catch (err) {
      // Ein wegen Abbruch (Stop/Archiv) gescheiterter Start überschreibt den Endzustand nicht mit `error`.
      if (session.abort.signal.aborted) return { ok: false, detail: "Start wurde abgebrochen." };
      const detail = err instanceof Error ? err.message : String(err);
      // Ein nur vorbereitetes Ziel (EPIC-P117, `stopped`) bleibt steuerbar — `stopped → error` gibt es nicht.
      if (session.record.status !== "stopped") await this.deps.setStatus(session, "error");
      await this.deps.emitSystem(session, "session.start_failed", { error: detail });
      return { ok: false, detail };
    }
  }
}
