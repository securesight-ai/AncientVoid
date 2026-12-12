import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import type { SessionRecord, SessionSpec, Ack, PendingOperation, WorkspaceManifest, MainSyncSettings, MainSyncApplyResult, MainSyncCheckResult, WorkspaceStatus } from "@ancientvoid/contracts";
import { actorKind } from "@ancientvoid/contracts";
import { type LiveSession, type SessionCreateOptions } from "../domain/session-state.ts";
import { SessionRuntime } from "./session-runtime.ts";
import type { SessionsOptions } from "./sessions-options.ts";
import type { MainSyncKandidat } from "./workspace-ports.ts";
import { SessionWorkplace } from "./session-workplace.ts";
import { SessionMainSync } from "./session-main-sync.ts";
import { SessionMirror } from "./session-mirror.ts";
import { SessionStart } from "./start-session.ts";
import { SessionArchive } from "./archive-session.ts";

/** sessions workspace-base: L/W-Delegation (T112.49/50). */
export abstract class SessionWorkspaceBase extends SessionRuntime {
  protected readonly workplaceUC: SessionWorkplace;
  protected readonly mainSyncUC: SessionMainSync;
  protected readonly mirrorUC: SessionMirror;
  protected readonly startUC: SessionStart;
  protected readonly archiveUC: SessionArchive;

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

    this.startUC = new SessionStart({
      live: this.live,
      store: this.store,
      registry: this.registry,
      worktrees: this.worktrees,
      checkoutLeases: this.checkoutLeases,
      collaborators: this.collaborators,
      logger: this.logger,
      metrics: this.metrics,
      mainSyncSettings: this.mainSyncSettings,
      defaultPermissionMode: this.defaultPermissionMode,
      persist: (record) => this.persist(record),
      emitSystem: (session, kind, payload) => this.emitSystem(session, kind, payload),
      setStatus: (session, status) => this.setStatus(session, status),
      secretHold: (prompt) => this.secretHold(prompt),
      createMirror: (parsed, actor) => this.mirrorUC.create(parsed, actor),
      resolveWorkplace: (sessionId, spec, ctx) => this.workplaceUC.resolveWorkplace(sessionId, spec, ctx),
      gateWorkspace: (session, baseSha, startSpec, actor) => this.workplaceUC.gateWorkspace(session, baseSha, startSpec, actor),
      emitPrompt: (session, text, actor, attachments) => this.emitPrompt(session, text, actor, attachments),
      emitEvents: (session, events) => this.emitEvents(session, events),
      withAttachments: (session, input) => this.withAttachments(session, input),
      withAccessHint: (session, original, prompt) => this.withAccessHint(session, original, prompt),
      emitMainSyncBaseEvent: (session, base) => this.emitMainSyncBaseEvent(session, base),
      makeContext: (session) => this.makeContext(session),
      createId: () => randomUUID(),
    });
    this.archiveUC = new SessionArchive({
      live: this.live,
      store: this.store,
      worktrees: this.worktrees,
      workspaceServices: this.workspaceServices,
      checkoutLeases: this.checkoutLeases,
      collaborators: this.collaborators,
      logger: this.logger,
      metrics: this.metrics,
      db: this.db,
      queue: this.queue,
      uncertainQueue: this.uncertainQueue,
      inFlightInputs: this.inFlightInputs,
      recovery: this.recovery,
      interruption: this.interruption,
      get: (sessionId) => this.get(sessionId),
      require: (sessionId) => this.require(sessionId),
      persist: (record) => this.persist(record),
      emitSystem: (session, kind, payload) => this.emitSystem(session, kind, payload),
      setStatus: (session, status) => this.setStatus(session, status),
      openStopped: (sessionId) => this.openStopped(sessionId),
      chainWork: (sessionId, work) => this.chainWork(sessionId, work),
      stop: (sessionId, actor) => this.stop(sessionId, actor),
      teardownWorkspaceOnce: (sessionId, actor) => this.workplaceUC.teardownWorkspaceOnce(sessionId, actor),
      tidyWorktree: (sessionId) => this.workplaceUC.tidyWorktree(sessionId),
      pathExists: (p) => existsSync(p),
      purgeSessionFiles: (sessionId) => this.purgeSessionFiles(sessionId),
    });

  }

  protected abstract chainWork<T>(sessionId: string, work: () => Promise<T>): Promise<T>;

  protected setMetaImpl(sessionId: string, meta: { title?: string | null; pinned?: boolean }): Promise<SessionRecord> {
    return this.archiveUC.setMeta(sessionId, meta);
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
    return this.archiveUC.setArchived(sessionId, archived);
  }

  /** ADR-0076 Nachtrag (Limit-Wiederaufnahme): ausdrückliche Nutzer-Option —
   * diese Session nach einem Kontingent-/Rate-Limit-Fenster automatisch
   * fortsetzen. Nur Menschen/Fleet (kein Agent hält sich so selbst am
   * Laufen, ADR-0076: „Kein HTTP-Agent kann … automatisches Resume
   * erzwingen"). Einschalten an einer fehlgeschlagenen Session überführt
   * den Limit-Fehler in die sichtbare Wiederaufnahme-Wartestellung. */
  protected async setAutoResumeOnLimitImpl(sessionId: string, on: boolean, actor?: string): Promise<SessionRecord> {
    return this.archiveUC.setAutoResumeOnLimit(sessionId, on, actor);
  }

  /**
   * EPIC-P14: archive a session and free its worktree when that loses nothing.
   * The flag is persisted first and never depends on the cleanup. The worktree
   * stays (and the session says why) while a turn runs, while a long-lived
   * worker has it as cwd, or when it holds work (BUG-0027: `hasWork`).
   */
  protected archiveImpl(sessionId: string, archived: boolean, actor?: string): Promise<SessionRecord> {
    return this.archiveUC.archive(sessionId, archived, actor);
  }

  private async archiveNow(sessionId: string, archived: boolean, actor?: string): Promise<SessionRecord> {
    return this.archiveUC.archiveNow(sessionId, archived, actor);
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
    return this.startUC.create(spec, actor, options);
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
    return this.startUC.launchAdapter(session, startSpec);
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
    return this.archiveUC.delete(sessionId, actor);
  }

  private async deleteNow(sessionId: string, actor?: string): Promise<Ack> {
    return this.archiveUC.delete(sessionId, actor);
  }

  /** SQLite-Zeilen, die sonst nach dem Löschen als Orphans wachsen. */
  private purgeSessionSidecars(sessionId: string): void {
    this.archiveUC.purgeSessionSidecars(sessionId);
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
