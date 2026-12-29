/**
 * EPIC-P112 T112.50 — Gruppe L (Archiv/Löschen/Meta), ohne extends.
 */
import type { Ack, SessionRecord, SessionStatus } from "@ancientvoid/contracts";
import { BRIDGE_TOKEN_PREFIX, REPORTER_TOKEN_PREFIX, actorKind } from "@ancientvoid/contracts";
import { type LiveSession, limitFailureInEvents, limitWindow } from "../domain/session-state.ts";
import type { HubLogger, HubMetrics } from "@ancientvoid/contracts";
import type { EventLog, SessionCollaborators, SessionRepository } from "./ports.ts";
import type { CheckoutLeases, Workplace, WorkspaceDienste } from "./workspace-ports.ts";
import type { SessionInterruption } from "./session-interruption.ts";
import type { SessionRecovery } from "./session-recovery.ts";
import type { SessionQueue } from "../domain/session-queue.ts";

export interface SessionArchiveDeps {
  live: Map<string, LiveSession>;
  store: EventLog;
  worktrees: Workplace | undefined;
  workspaceServices: WorkspaceDienste;
  checkoutLeases: CheckoutLeases;
  collaborators: SessionCollaborators;
  logger: HubLogger;
  metrics: HubMetrics | undefined;
  repo: SessionRepository;
  queue: SessionQueue;
  uncertainQueue: Set<string>;
  inFlightInputs: Map<string, Set<string>>;
  recovery: SessionRecovery;
  interruption: SessionInterruption;
  get: (sessionId: string) => SessionRecord | undefined;
  require: (sessionId: string) => SessionRecord;
  persist: (record: SessionRecord) => void;
  emitSystem: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
  appendCold: (record: SessionRecord, kind: string, payload: Record<string, unknown>) => Promise<void>;
  setStatus: (session: LiveSession, status: SessionStatus) => Promise<void>;
  openStopped: (sessionId: string) => LiveSession | undefined;
  chainWork: <T>(sessionId: string, work: () => Promise<T>) => Promise<T>;
  stop: (sessionId: string, actor?: string) => Promise<Ack>;
  teardownWorkspaceOnce: (sessionId: string, actor?: string) => Promise<"none" | "ok" | "failed">;
  tidyWorktree: (sessionId: string) => Promise<void>;
  /** BUG-0385: Prozesse mit Session-Marker und cwd im Worktree der Session beenden. */
  terminateSessionProcesses: (sessionId: string, worktreePath: string) => Promise<number[]>;
  pathExists: (path: string) => boolean;
  purgeSessionFiles: (sessionId: string) => Promise<void>;
  purgeSessionArtifacts?: ((sessionId: string) => Promise<void>) | undefined;
  revokeToken?: ((label: string) => number) | undefined;
  /**
   * Plan Schritt 9 (Punkt 2, Teil 2): Harnesses halten eigene Kopien der Gespräche (FreeHand in
   * `~/.freehand/sessions`). Der Auftrag „dieses Gespräch löschen“ schließt die Kopie **dieses einen**
   * Gesprächs ein — der Harness vergisst sie selbst, der Hub deutet keine seiner Dateien.
   */
  vergisstGespraech?: ((adapterId: string, kenner: string) => Promise<boolean>) | undefined;
}

export class SessionArchive {
  private readonly deps: SessionArchiveDeps;
  constructor(deps: SessionArchiveDeps) { this.deps = deps; }

  async setMeta(sessionId: string, meta: { title?: string | null; pinned?: boolean }): Promise<SessionRecord> {
    return this.deps.chainWork(sessionId, async () => {
      const live = this.deps.live.get(sessionId) ?? this.deps.openStopped(sessionId);
      const record = live?.record ?? this.deps.require(sessionId);
      if (meta.title !== undefined) {
        record.title = meta.title?.trim() ? meta.title.trim().slice(0, 80) : null;
        record.titleSource = record.title ? "manual" : "auto";
        record.focus = record.title ? { text: record.title, source: "manual", setAt: new Date().toISOString() } : null;
        if (live) await this.deps.emitSystem(live, "session.focus", { focus: record.focus });
      }
      if (meta.pinned !== undefined) record.pinned = meta.pinned;
      this.deps.persist(record);
      return record;
    });
  }

  /** ADR-0162: „erledigt“ setzen und aufheben — Zustand, Ereignis und Snapshot in der Kette der Session. */
  setDone(sessionId: string, done: boolean, actor?: string): Promise<SessionRecord> {
    return this.deps.chainWork(sessionId, () => this.applyDone(sessionId, done, actor, done ? "session.done_set" : "session.done_cleared"));
  }

  /** Ein neuer Auftrag hebt „erledigt“ auf; läuft in der Kette des Prompts. */
  async clearDone(session: LiveSession): Promise<void> {
    if (session.record.doneAt === null) return;
    await this.applyDone(session.record.id, false, undefined, "session.done_cleared", { reason: "new_prompt" });
  }

  private async applyDone(sessionId: string, done: boolean, actor: string | undefined, kind: string, extra: Record<string, unknown> = {}): Promise<SessionRecord> {
    const live = this.deps.live.get(sessionId);
    const record = live?.record ?? this.deps.require(sessionId);
    record.doneAt = done ? new Date().toISOString() : null;
    record.doneBy = done ? (actor ?? null) : null;
    record.updatedAt = new Date().toISOString();
    this.deps.persist(record);
    const payload = { doneAt: record.doneAt, actor: actor ?? null, ...extra };
    if (live) await this.deps.emitSystem(live, kind, payload);
    else await this.deps.appendCold(record, kind, payload);
    return record;
  }

  /** ADR-0162 (AC-P123-10): der abgewiesene Versuch eines Agenten kommt ins Journal. */
  async noteDoneAttempt(sessionId: string, actor: string): Promise<void> {
    const live = this.deps.live.get(sessionId);
    const record = live?.record ?? this.deps.require(sessionId);
    const payload = { actor, detail: "Nur ein Mensch setzt oder hebt „erledigt“." };
    if (live) await this.deps.emitSystem(live, "session.done_denied", payload);
    else await this.deps.appendCold(record, "session.done_denied", payload);
  }

  setArchived(sessionId: string, archived: boolean): SessionRecord {
    const live = this.deps.live.get(sessionId);
    const record = live?.record ?? this.deps.require(sessionId);
    record.archived = archived;
    record.updatedAt = new Date().toISOString();
    this.deps.persist(record);
    return record;
  }

  async setAutoResumeOnLimit(sessionId: string, on: boolean, actor?: string): Promise<SessionRecord> {
    if (actorKind(actor) !== "human" && actorKind(actor) !== "fleet") throw new Error("Nur Menschen dürfen die Limit-Wiederaufnahme schalten.");
    const session = this.deps.live.get(sessionId);
    const record = session?.record ?? this.deps.require(sessionId);
    record.autoResumeOnLimit = on;
    record.updatedAt = new Date().toISOString();
    this.deps.persist(record);
    if (!on || !session || record.status !== "error") return record;
    const events = await this.deps.store.replay(sessionId);
    if (!limitFailureInEvents(events, Date.now())) return record;
    await this.deps.setStatus(session, "interrupted");
    const blockedUntil = limitWindow(events, Date.now()).blockedUntil;
    await this.deps.emitSystem(session, "session.interrupted", {
      kind: "session.interrupted", reason: "provider_limit", since: new Date().toISOString(),
      lastTurnId: null, autoResumeEligible: true, limit: true, ...(blockedUntil !== undefined ? { resumesAt: blockedUntil } : {}),
    });
    this.deps.recovery.schedule(session);
    return this.deps.live.get(sessionId)?.record ?? record;
  }

  archive(sessionId: string, archived: boolean, actor?: string): Promise<SessionRecord> {
    return this.deps.chainWork(sessionId, () => this.archiveNow(sessionId, archived, actor));
  }

  async archiveNow(sessionId: string, archived: boolean, actor?: string): Promise<SessionRecord> {
    await this.deps.interruption.settled(sessionId);
    let servicesAlreadyStopped = false;
    // BUG-0390: eine Session mit laufender Arbeit hält den Checkout (`holdsCheckout`) —
    // erst beenden wie eine unterbrochene, dann die Lease freigeben.
    if (archived && this.deps.get(sessionId)?.status === "interrupted") {
      this.deps.openStopped(sessionId);
      await this.deps.stop(sessionId, actor);
      servicesAlreadyStopped = true;
    } else if (archived && ["starting", "working", "waiting_approval"].includes(this.deps.get(sessionId)?.status ?? "")) {
      await this.deps.stop(sessionId, actor);
      servicesAlreadyStopped = true;
    }
    const record = this.setArchived(sessionId, archived);
    if (archived) {
      // ADR-0164: eine archivierte Session meldet keine Arbeit mehr; kommt sie zurück, reicht der nächste Worker-Start einen neuen Zugang.
      this.deps.revokeToken?.(`${REPORTER_TOKEN_PREFIX}${sessionId}`);
      this.deps.checkoutLeases.release(sessionId); // ADR-0057: das direkte Projekt selbst bleibt unangetastet
      // EPIC-P29 T29.5/T29.7 (ADR-0051 §3): eigene Services beenden — auch
      // adoptierte einer BEENDETEN Session ohne Live-Sitzung (Hard-Kill nach
      // Zugende; ohne diesen Zweig überlebte der Dienst die Archivierung —
      // E2E workspace-runtime deckt den Fall). Dann genehmigter Teardown
      // (idempotent — genau einmal), DANACH die P14-Prüfungen. Teardown-
      // Fehler ⇒ Worktree bleibt mit Grund.
      const live = this.deps.live.get(sessionId);
      const servicesRunning = this.deps.workspaceServices.list(sessionId).some((row) => row.state === "starting" || row.state === "ready" || row.state === "probing");
      if (live && !servicesAlreadyStopped) {
        await this.deps.workspaceServices
          .stopAll(sessionId, (kind, payload) => this.deps.emitSystem(live, kind, payload))
          .catch((err) => this.deps.logger.warn("service stop on archive failed", { sessionId, err: err instanceof Error ? err.message : String(err) }));
      } else if (!live && servicesRunning) {
        // ohne Live-Sitzung: trotzdem beenden — ohne Events, der Zustand
        // steht in den Service-Zeilen (die K7-Projektion liest die DB-Zeilen).
        await this.deps.workspaceServices.stopAll(sessionId, async () => undefined).catch((err) =>
          this.deps.logger.warn("service stop on archive failed", { sessionId, err: err instanceof Error ? err.message : String(err) }),
        );
      }
      const teardown = await this.deps.teardownWorkspaceOnce(sessionId, actor);
      if (teardown === "failed") return record;
      await this.deps.tidyWorktree(sessionId);
      const folded = live?.workspace ?? (live ? this.deps.collaborators.workspace.foldWorkspaceState(await this.deps.store.replay(sessionId)) : null);
      if (live && folded && this.deps.worktrees && !this.deps.pathExists(this.deps.worktrees.pathFor(sessionId))) {
        await this.deps.emitSystem(live, "workspace.archived", { manifestHash: folded.manifestHash ?? null });
      }
    }
    return record;
  }

  delete(sessionId: string, actor?: string): Promise<Ack> {
    return this.deps.chainWork(sessionId, () => this.deleteNow(sessionId, actor));
  }

  async deleteNow(sessionId: string, actor?: string): Promise<Ack> {
    await this.deps.interruption.settled(sessionId);
    const record = this.deps.get(sessionId);
    if (!record) return { ok: true };
    const live = this.deps.live.get(sessionId);
    if (live && record.status === "stopping") return { ok: false, detail: "Die Session wird gerade gestoppt. Bitte danach erneut löschen." };
    if (live && record.status !== "error" && record.status !== "stopped" && record.status !== "parked") {
      if (!record.archived) return { ok: false, detail: "Die Session läuft noch — erst stoppen, dann löschen." };
      const stopped = await this.deps.stop(sessionId, actor);
      if (!stopped.ok) return stopped;
    }
    live?.abort.abort();
    // EPIC-P29: Services gehören zur Session — auch beim Löschen werden nur
    // nachweisbar eigene Prozesse beendet, dann erst der Worktree entfernt.
    try {
      await this.deps.workspaceServices.stopAll(sessionId, (kind, payload) => (live ? this.deps.emitSystem(live, kind, payload) : Promise.resolve()));
      // BUG-0246: auch ohne worktreeSha aufräumen, falls der Ordner noch liegt;
      // remove ist resilient gegen tote/fehlende Projekt-Repos.
      const worktreePath = this.deps.worktrees?.pathFor(sessionId);
      if (this.deps.worktrees && worktreePath !== undefined && (record.worktreeSha !== null || this.deps.pathExists(worktreePath))) {
        await this.deps.worktrees.remove(sessionId, record.project);
        // BUG-0385: der Worktree ist weg — was aus der Session noch läuft
        // (Worker, Terminal, Preview), würde sonst mit gelöschtem cwd überleben.
        // Darf das Löschen nie scheitern lassen.
        try {
          const pids = await this.deps.terminateSessionProcesses(sessionId, worktreePath);
          if (pids.length > 0) this.deps.logger.info("session processes terminated on delete", { sessionId, pids });
        } catch (err) {
          this.deps.logger.warn("session processes on delete not terminated", { sessionId, err: err instanceof Error ? err.message : String(err) });
        }
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      this.deps.logger.warn("workspace cleanup on delete failed", { sessionId, err: detail });
      return { ok: false, detail: `Workspace konnte nicht aufgeräumt werden: ${detail}` };
    }
    this.deps.checkoutLeases.release(sessionId);
    await this.deps.store.destroySession(sessionId);
    this.deps.live.delete(sessionId);
    for (const item of this.deps.queue.list(sessionId)) this.deps.uncertainQueue.delete(item.id);
    this.deps.queue.clear(sessionId);
    // T17.4: no attempt can settle for a deleted session — its reserved
    // input ids would leak into the map forever.
    this.deps.inFlightInputs.delete(sessionId);
    // EPIC-P29 / BUG-0246: alle session-gebundenen Zeilen und Dateien mitnehmen.
    this.deps.repo.purgeSidecars(sessionId);
    await this.deps.purgeSessionFiles(sessionId);
    await this.purgeSessionArtifacts(sessionId);
    // BUG-0384: endet die Permission-Bridge nicht sauber, blieb das Token für immer.
    // Plan Schritt 9: die Kopie des Harness für genau dieses Gespräch. Ein Fehlschlag verhindert das
    // Löschen nicht — die Hub-Seite ist weg, die Kopie bleibt sichtbar und kann nachgelöscht werden.
    if (record.nativeSessionId && this.deps.vergisstGespraech) {
      try {
        const vergessen = await this.deps.vergisstGespraech(record.adapter, record.nativeSessionId);
        this.deps.logger.info(vergessen ? "harness conversation copy forgotten" : "harness conversation copy kept", {
          sessionId, adapter: record.adapter,
        });
      } catch (err) {
        this.deps.logger.warn("harness conversation copy not forgettable", {
          sessionId, adapter: record.adapter, err: err instanceof Error ? err.message : String(err),
        });
      }
    }
    this.deps.revokeToken?.(`${BRIDGE_TOKEN_PREFIX}${sessionId}`);
    // ADR-0164: der Zugang für Arbeits-Meldungen gehört zur Session und endet mit ihr.
    this.deps.revokeToken?.(`${REPORTER_TOKEN_PREFIX}${sessionId}`);
    this.deps.repo.remove(sessionId);
    this.deps.metrics?.inc("sessions_deleted");
    this.deps.logger.info("session deleted", { sessionId, adapter: record.adapter });
    return { ok: true };
  }

  /** BUG-0383: gesicherte Ergebnisse mitnehmen — ein Fehler daraus hält das Löschen nicht auf. */
  private async purgeSessionArtifacts(sessionId: string): Promise<void> {
    if (!this.deps.purgeSessionArtifacts) return;
    try {
      await this.deps.purgeSessionArtifacts(sessionId);
    } catch (err) {
      this.deps.logger.warn("attachment purge on delete failed", { sessionId, err: err instanceof Error ? err.message : String(err) });
    }
  }
}
