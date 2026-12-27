/**
 * EPIC-P112 T112.49 — Gruppe W (Main-Sync), ohne extends.
 */
import type { MainSyncApplyResult, MainSyncCheckResult, MainSyncSettings } from "@ancientvoid/contracts";
import { MAIN_SYNC_DEFAULTS } from "@ancientvoid/contracts";
import type { LiveSession } from "../domain/session-state.ts";
import type { EventLog, SessionCollaborators } from "./ports.ts";
import type { MainSyncKandidat } from "./workspace-ports.ts";

export interface SessionMainSyncDeps {
  live: Map<string, LiveSession>;
  store: EventLog;
  collaborators: SessionCollaborators;
  mainSyncSettings: ((projectPath: string) => MainSyncSettings) | undefined;
  emitSystem: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
}

export class SessionMainSync {
  private readonly deps: SessionMainSyncDeps;

  constructor(deps: SessionMainSyncDeps) {
    this.deps = deps;
  }

  mainSyncTargets(sessionId: string): { session: LiveSession } | { error: string } {
    const session = this.deps.live.get(sessionId);
    if (!session) return { error: "Session nicht gefunden oder nicht live" };
    if (!session.worktreeIsolated || session.record.workspaceMode !== "worktree") {
      return { error: "Session arbeitet ohne Worktree-Isolation — Main-Sync greift nicht (session.no_worktree_isolation im Verlauf)" };
    }
    return { session };
  }

  /**
   * EPIC-P67 §3.3: kein offener Zug, kein offener Prozess. Ein fortbestehender Worker (EPIC-P14) ist
   * kein offener Prozess in diesem Sinn — er lebt zwischen den Zügen weiter und wartet; ob ein Zug läuft,
   * sagt der Status. Als offene Arbeit zählte er jede ACP-Session als beschäftigt, egal wie lange sie wartete
   * (BUG-0479).
   */
  private openWork(session: LiveSession): string[] {
    const offene: string[] = [];
    if ((session.activeWorkers ?? 0) > 0) offene.push(`${session.activeWorkers} Zug-Prozess${session.activeWorkers === 1 ? "" : "e"}`);
    if (session.activities.size > 0) offene.push(`${session.activities.size} Nebenlauf${session.activities.size === 1 ? "" : "läufe"}`);
    return offene;
  }

  mainSyncSessionWaiting(session: LiveSession): boolean {
    return this.openWork(session).length === 0 && (session.record.status === "idle" || session.record.status === "parked" || session.record.status === "interrupted");
  }

  candidates(): MainSyncKandidat[] {
    const out: MainSyncKandidat[] = [];
    for (const session of this.deps.live.values()) {
      if (!session.worktreeIsolated || session.record.workspaceMode !== "worktree") continue;
      out.push( {
        sessionId: session.record.id,
        projectPath: session.record.project,
        workdir: session.workdir,
        waiting: this.mainSyncSessionWaiting(session),
      });
    }
    return out;
  }

  async mainSyncSettingsFor(project: string): Promise<MainSyncSettings> {
    return this.deps.mainSyncSettings?.(project) ?? MAIN_SYNC_DEFAULTS;
  }

  async lastMainSyncAt(sessionId: string): Promise<string | null> {
    const events = await this.deps.store.replay(sessionId);
    for (let i = events.length - 1; i >= 0; i -= 1) {
      const payload = events[i]!.payload as { kind?: string };
      if (payload.kind === "workspace.main_sync_applied") return events[i]!.ts;
    }
    return null;
  }

  async check(sessionId: string): Promise<MainSyncCheckResult> {
    const targets = this.mainSyncTargets(sessionId);
    if ("error" in targets) throw new Error(targets.error);
    const { session } = targets;
    const settings = await this.mainSyncSettingsFor(session.record.project);
    // BUG-0260: „kein Haupt-Fern“ ist eine benannte Lage, kein Fehler. Stufe 1
    // (worktree.ts) behandelt sie schon so — hier durfte die Sessions-Akte
    // trotzdem mit `main_sync_failed` vollgemuellert werden, weil der Fetch
    // unbedingt versucht wurde.
    if ((await this.deps.collaborators.workspace.originRemoteUrl(session.record.project)) === null) {
      throw new Error(`Main-Sync nicht moeglich: Projekt ${session.record.project} hat kein Haupt-Fern 'origin'`);
    }
    const branch = await this.deps.collaborators.workspace.resolveMainBranch(session.record.project, settings);
    const engine = this.deps.collaborators.workspace.mainSyncEngine();
    try {
      await this.deps.collaborators.workspace.fetchMainBranch(session.record.project, branch, settings.fetchTimeoutSec);
    } catch (err) {
      const failure = this.deps.collaborators.workspace.classifyFetchError(err);
      await this.deps.emitSystem(session, "workspace.main_sync_failed", { reason: failure.reason, ...(failure.detail ? { detail: failure.detail } : {}) });
      throw new Error(`Fetch von origin/${branch} gescheitert (${failure.reason})`, { cause: err });
    }
    const measure = await engine.measure(session.workdir, branch);
    const dry = await engine.dryRun(session.workdir, branch);
    await this.deps.emitSystem(session, "workspace.main_sync_checked", {
      behind: measure.behind,
      ahead: measure.ahead,
      clean: measure.clean,
      checkedAt: measure.checkedAt,
    });
    return {
      sessionId,
      branch,
      behind: measure.behind,
      ahead: measure.ahead,
      clean: measure.clean,
      conflicts: dry.clean ? null : dry.conflicts,
      checkedAt: measure.checkedAt,
      lastSyncedAt: await this.lastMainSyncAt(sessionId),
    };
  }

  async apply(sessionId: string, opts: { skipFetch?: boolean; conflictStrategy?: "abort" | "favor-session" } = {}): Promise<MainSyncApplyResult> {
    const targets = this.mainSyncTargets(sessionId);
    if ("error" in targets) throw new Error(targets.error);
    const { session } = targets;
    if (!this.mainSyncSessionWaiting(session)) {
      const offene = this.openWork(session);
      const skipped = {
        outcome: "skipped" as const,
        reason: "session-busy",
        detail: `Session ist ${session.record.status}${offene.length > 0 ? `, offen: ${offene.join(" und ")}` : ""} — Merge nur auf wartender Session (AC-P67-6)`,
      };
      await this.deps.emitSystem(session, "workspace.main_sync_skipped", { reason: skipped.reason, detail: skipped.detail });
      return skipped;
    }
    const settings = await this.mainSyncSettingsFor(session.record.project);
    // BUG-0260: ohne Haupt-Fern gibt es nichts anzuwenden — gleicher Grund wie im
    // Check, damit die Route nicht auf 502 faellt und die Akte fuellt.
    if ((await this.deps.collaborators.workspace.originRemoteUrl(session.record.project)) === null) {
      throw new Error(`Main-Sync nicht moeglich: Projekt ${session.record.project} hat kein Haupt-Fern 'origin'`);
    }
    const branch = await this.deps.collaborators.workspace.resolveMainBranch(session.record.project, settings);
    const engine = this.deps.collaborators.workspace.mainSyncEngine();
    if (!opts.skipFetch) {
      try {
        await this.deps.collaborators.workspace.fetchMainBranch(session.record.project, branch, settings.fetchTimeoutSec);
      } catch (err) {
        const failure = this.deps.collaborators.workspace.classifyFetchError(err);
        const failed = { outcome: "failed" as const, reason: failure.reason, ...(failure.detail ? { detail: failure.detail } : {}) };
        await this.deps.emitSystem(session, "workspace.main_sync_failed", { reason: failed.reason, ...(failed.detail ? { detail: failed.detail } : {}) });
        return failed;
      }
    }
    let result: MainSyncApplyResult;
    try {
      result = (await engine.apply(session.workdir, branch, ...(opts.conflictStrategy ? [{ conflictStrategy: opts.conflictStrategy }] : []))) as MainSyncApplyResult;
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      result = { outcome: "failed", reason: "unknown", detail: detail.slice(0, 500) };
    }
    if (result.outcome === "applied") {
      await this.deps.emitSystem(session, "workspace.main_sync_applied", { from: result.from, to: result.to, files: result.files, ...(result.autoResolved && result.autoResolved.length > 0 ? { autoResolved: result.autoResolved } : {}) });
    } else if (result.outcome === "conflict") {
      await this.deps.emitSystem(session, "workspace.main_sync_conflict", { files: result.files });
    } else {
      await this.deps.emitSystem(session, "workspace.main_sync_skipped", { reason: result.reason, ...(result.detail ? { detail: result.detail } : {}) });
    }
    return result;
  }
}
