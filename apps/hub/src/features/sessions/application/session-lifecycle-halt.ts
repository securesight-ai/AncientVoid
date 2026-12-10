import type { Ack, Adapter, SessionRecord } from "@ancientvoid/contracts";
import type { ResumableAdapter } from "../../../../../../packages/core/src/platform/index.ts";
import { type QueuedPrompt } from "../../../../../../packages/core/src/modules/sessions/session-queue.ts";
import { type LiveSession } from "../domain/session-state.ts";
import { foldActivities, skillNameFromEvents } from "../../../../../../packages/core/src/modules/sessions/session-state.ts";
import { RECOVERY_CONCURRENCY, mapLimit } from "./session-lifecycle-shared.ts";
import { SessionLifecycleSteer } from "./session-lifecycle-steer.ts";

/** T106.61: stop / park / recover / drain slice. */
export abstract class SessionLifecycleHalt extends SessionLifecycleSteer {

  protected abstract deliverQueued(session: LiveSession, item: QueuedPrompt, actor?: string): Promise<Ack>;
  protected abstract queuedImpl(sessionId: string): QueuedPrompt[];
  protected abstract sendQueuedNowImpl(sessionId: string, queueId: string, actor?: string): Promise<Ack>;
  protected abstract unqueueImpl(sessionId: string, queueId: string, actor?: string): Promise<boolean>;
  protected abstract editQueuedImpl(
    sessionId: string,
    queueId: string,
    patch: { text?: string | undefined; move?: "front" | "back" | undefined },
    actor?: string,
    options?: { allowSecrets?: boolean },
  ): Promise<Ack>;
  protected override async stopImpl(sessionId: string, actor?: string): Promise<Ack> {
    const session = this.live.get(sessionId);
    if (!session) return { ok: false, detail: "session not live" };
    session.record.parkReason = null; // ADR-0008: leaving "parked" (if it was) for good, never a stale reason
    await this.setStatus(session, "stopping");
    for (const item of this.queue.list(sessionId)) this.uncertainQueue.delete(item.id);
    this.queue.clear(sessionId); // Stop heißt: nichts mehr senden, auch nichts Vorgemerktes
    session.abort.abort();
    try {
      if (session.handle) await session.adapter.stop(session.handle, this.makeContext(session));
    } finally {
      // EPIC-P29 T29.4: eigene Services zuerst beenden — nur nachgewiesen
      // eigene Prozesse (ADR-0051 §4); ihr cwd liegt im Worktree und würde
      // jede saubere Entsorgung als "in Benutzung" blocken.
      await this.workspaceServices
        .stopAll(sessionId, (kind, payload) => this.emitSystem(session, kind, payload))
        .catch((err) => this.logger.warn("service stop failed", { sessionId, err: err instanceof Error ? err.message : String(err) }));
      // EPIC-P29 T29.5: genehmigter Teardown läuft hier, solange der
      // Worktree existiert — Scheitern hält ihn fest (workspace.cleanup_failed).
      const teardown = await this.teardownWorkspaceOnce(sessionId, actor).catch(() => "failed" as const);
      // T2.1: clean up the isolated worktree once the adapter is done with
      // it — but only a clean one. BUG-0027: `remove --force` + `branch -D`
      // destroyed every uncommitted file and commit an agent had made.
      // A worktree with work stays, and "Weiter" continues in it.
      // Removal failures are a disk-hygiene problem to surface, not a
      // reason to leave the session stuck in "stopping".
      if (session.worktreeIsolated && this.worktrees) {
        try {
          if (teardown === "failed") {
            await this.emitSystem(session, "session.worktree_kept", {
              path: this.worktrees.pathFor(session.record.id),
              branch: this.worktrees.branchFor(session.record.id),
              reason: "teardown",
            });
          } else if (await this.worktrees.hasWork(session.record.id, session.record.worktreeSha, session.record.project)) {
            await this.emitSystem(session, "session.worktree_kept", {
              path: this.worktrees.pathFor(session.record.id),
              branch: this.worktrees.branchFor(session.record.id),
            });
          } else {
            await this.worktrees.remove(session.record.id, session.record.project);
          }
        } catch (err) {
          await this.emitSystem(session, "session.worktree_cleanup_failed", {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      await this.setStatus(session, "stopped");
      this.checkoutLeases.release(sessionId); // ADR-0057: Stop gibt nur die Lease frei, nie das Projekt
      await this.emitSystem(session, "session.stopped", { actor: actor ?? null });
      this.metrics?.inc("sessions_stopped");
      this.logger.info("session stopped", { sessionId, adapter: session.record.adapter });
      this.dispatchDigest(session);
    }
    return { ok: true };
  }

  protected override async parkImpl(sessionId: string, actor?: string): Promise<Ack> {
    const session = this.live.get(sessionId);
    if (!session) return { ok: false, detail: "session not live" };
    await this.parkFor(session, "manual", actor);
    return { ok: true };
  }

  /** T2.7/ADR-0008: the one place any kind of park actually happens —
   * records WHY, so a later budget top-up knows whether it's the right
   * reason to auto-resume (see applyBudgetTopUp). */
  protected override async parkFor(session: LiveSession, reason: SessionRecord["parkReason"], actor?: string): Promise<void> {
    // Real bug found live-testing T2.7: this used to only flip the hub's
    // OWN status label — an adapter with any free-running work (a real
    // CLI process still streaming, a generator loop like adapter-dummy's)
    // kept right on going and kept right on costing money, since nothing
    // ever told it to stop. "Fail-closed" requires actually reaching the
    // adapter, not just relabeling it: SteerInput{kind:"park"} is the
    // real, existing adapter-level pause mechanism (adapter-dummy already
    // implements it) — every park (manual, budget, daily-cap) now uses it
    // before the hub status changes underneath it.
    session.parkGeneration = (session.parkGeneration ?? 0) + 1;
    if (!session.handle) session.abort.abort();
    if (session.handle) {
      try {
        await session.adapter.steer(session.handle, { kind: "park" }, this.makeContext(session));
      } catch (err) {
        await this.emitSystem(session, "session.park_signal_failed", {
          reason,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    session.record.parkReason = reason;
    await this.setStatus(session, "parked");
    await this.emitSystem(session, "session.parked", { reason, actor: actor ?? null });
  }

  protected async recoverAllImpl(): Promise<{ recovered: number; failed: number; reaped: string[]; uncontrolled: number }> {
    const t0 = performance.now();
    const persisted = this.list();
    const keepWorkers: string[] = [];
    let recovered = 0;
    let failed = 0;
    let uncontrolled = 0;

    type Outcome = "recovered" | "failed" | "uncontrolled";
    const recoverOne = async (record: SessionRecord): Promise<Outcome> => {
      if (record.status === "stopped") {
        // Loaded when opened (openStopped), so recovery time does not grow
        // with the history of finished runs.
        return "recovered";
      }
      if (record.controlMode === "mirror") {
        // A mirror is a read-only view with no adapter of its own — nothing
        // to recover, it refreshes from opencode's store when opened.
        return "recovered";
      }
      const events = await this.store.replay(record.id);
      const lastSeq = events.length > 0 ? events[events.length - 1]!.seq : 0;
      const registered = this.registry.get(record.adapter);
      // T2.1: a session that had real worktree isolation before the crash
      // gets the same deterministic path back — the worktree itself is
      // still on disk (only the hub process died), so this is a real
      // re-attach, not a re-creation.
      const workdir =
        record.worktreeSha !== null && this.worktrees ? this.worktrees.pathFor(record.id) : record.project;
      const recoveredSkill = skillNameFromEvents(events);
      const session: LiveSession = {
        record: { ...record, lastSeq },
        adapter: registered?.adapter ?? null as unknown as Adapter,
        handle: null,
      activities: new Map(),
        abort: new AbortController(),
        subscribers: new Set(),
        workdir,
        worktreeIsolated: workdir !== record.project,
        ...(recoveredSkill ? { skillName: recoveredSkill } : {}),
        // Not itself persisted (no JSONL/system-event replay here) — but
        // honestly recomputable from the record's own real numbers, so a
        // recovered session that was already past 80% before the crash
        // doesn't spuriously re-fire the warning on its first post-
        // recovery event.
        budgetWarned: record.budgetUsd !== null && record.costUsd >= record.budgetUsd * 0.8,
      };
      // ADR-0074 (BUG-0155, K7): offene Aktivitäten aus dem JSONL falten —
      // Recovery lügt nicht über Arbeit, die vor dem Crash angemeldet war.
      session.activities = foldActivities(events);
      this.live.set(record.id, session);
      for (const event of events) {
        const id = event.payload.queueId;
        if (typeof id !== "string") continue;
        if (event.payload.kind === "session.queue_submitting") this.uncertainQueue.add(id);
        if (event.payload.kind === "session.queue_ack" || event.payload.kind === "session.unqueued") this.uncertainQueue.delete(id);
      }
      for (const item of this.queue.list(record.id)) {
        if (this.hasSeenInput(record.id, item.id)) {
          this.queue.remove(record.id, item.id);
          this.uncertainQueue.delete(item.id);
        }
      }
      const lastMain = events.findLast(e => e.payload.kind === "session.main_turn_end" || e.payload.kind === "session.main_turn_start");
      session.mainTurnIdle = lastMain?.payload.kind === "session.main_turn_end";
      // BUG-0209: nach dem Hauptzugende offene Werkzeugaufrufe sind verwaist; steht die
      // Session deshalb noch auf working, ist der Zug fertig — nicht ein Fall für Adoption.
      if (session.mainTurnIdle && session.activities.size > 0) {
        await this.dropOrphanedTools(session);
        if (session.activities.size === 0 && record.status === "working") {
          await this.setStatus(session, "idle");
          await this.emitSystem(session, "session.turn_end", { code: 0 });
        }
      }
      // EPIC-P29 (K7, ADR-0051 §5): Workspace-Phase aus den Events falten
      // und hängengebliebene Operationen als unklar markieren — genau ein
      // needs_attention-Event je Operation, kein automatischer Re-Run.
      const foldedWorkspace = this.collaborators.workspace.foldWorkspaceState(events);
      if (foldedWorkspace) {
        session.workspace = { phase: foldedWorkspace.phase, manifestHash: foldedWorkspace.manifestHash ?? "", baseSha: record.worktreeSha ?? "", pendingApprovalId: null };
      }
      const unclear = await this.workspaces.reconcileAfterCrash(record.id, (kind, payload) => this.emitSystem(session, kind, payload));
      if (unclear > 0 && session.workspace) session.workspace.phase = "needs_attention";
      // EPIC-P29 T29.4: Services als `probing` markieren und asynchron
      // adoptieren/prüfen — blockiert den Restore nicht (ADR-0051 §5, K7).
      if (this.workspaceServices.list(record.id).length > 0) {
        this.workspaceServices.reconcile(record.id, (kind, payload) => this.emitSystem(session, kind, payload));
      }
      if (foldedWorkspace && record.status === "waiting_approval") {
        // EPIC-P29: eine auf Manifest-Freigabe wartende Session hat nichts
        // zu adoptieren — Journal/Phase wiederherstellen, dem Menschen
        // steuerbar lassen (kein "observed", kein Auto-Re-Run).
        await this.emitSystem(session, "session.recovered", { events: events.length, lastSeq, controllable: true });
        return "recovered";
      }
      if (record.status === "interrupted") {
        await this.interruption.repair(session);
        if (this.autoResumeInterrupted || record.autoResumeOnLimit) this.recovery.schedule(session);
        return "recovered";
      }
      if (record.status === "error" && registered) {
        await this.emitSystem(session, "session.recovered", { events: events.length, lastSeq, controllable: true });
        return "recovered";
      }
      if (session.mainTurnIdle && session.activities.size > 0 && [...session.activities.values()].every(work => work.source === "external")) {
        await this.emitSystem(session, "session.recovered", { events: events.length, lastSeq, controllable: true, background: true });
        return "recovered";
      }
      // ADR-0050/BUG-0092: Bei beendeten Zügen ohne persistenten Adapter-
      // Prozess (idle, geparkt) lief vor dem Crash nichts, das adoptiert
      // werden könnte — adapter.recover() hätte dem Adapter einen NEUEN
      // Lauf gestartet. Journal/Status wiederherstellen, steuerbar lassen;
      // ein neuer Prompt startet normal über steer. Ausnahme (ADR-0129): ein
      // Lauf, der zwischen zwei Zügen selbst weiterarbeitet, sagt das an.
      const between = !record.persistentWorker && (record.status === "idle" || record.status === "parked");
      if (between && !(await (registered?.adapter as ResumableAdapter | undefined)?.resumesWhileIdle?.(record.id))) {
        await this.emitSystem(session, "session.recovered", { events: events.length, lastSeq, controllable: true });
        return "recovered";
      }

      // ADR-0074 (BUG-0155): Externe Aktivitäten laufen unabhängig vom Hub
      // weiter (registrierte Jobs mit eigenem Herzschlag) — Recovery unter-
      // bricht sie nicht, die Session bleibt ehrlich `working`. Das gilt
      // aber nur für Arbeit, die den Hub-Crash überleben kann: Provider-
      // Aktivitäten sterben mit dem Worker, und ein nachweisbar offener Zug
      // (main_turn_start ohne Ende) ist abgeschnitten, egal was außen
      // weiterläuft — beides davon gehört zur Adoption/Unterbrechung unten,
      // nicht dauerhaft `working` (BUG-0165).
      const externalOnly = session.activities.size > 0 && [...session.activities.values()].every((work) => work.source === "external");
      if (externalOnly && session.mainTurnIdle !== false) {
        await this.emitSystem(session, "session.recovered", {
          events: events.length,
          lastSeq,
          controllable: false,
          openActivities: [...session.activities.values()].map((a) => a.label),
        });
        return "recovered";
      }

      if (!registered) {
        await this.setStatus(session, "error");
        await this.emitSystem(session, "session.recovery_failed", {
          reason: `adapter "${record.adapter}" not registered`,
        });
        return "failed";
      }
      try {
        if (registered.adapter.recover) {
          const handle = await registered.adapter.recover(
            record.id,
            lastSeq,
            this.makeContext(session),
          );
          session.handle = handle;
        }
        if ((record.status === "working" || record.status === "starting") && (session.adopted === false || !session.handle)) {
          await this.interruption.interrupt(session, "hub_restart");
          // BUG-0165: Provider-Aktivitäten starben mit dem Worker — niemand
          // meldet ihr Ende mehr. Ehrlich schließen, sonst blockiert der
          // tote Eintrag nach jeder Wiederaufnahme das Laufende (closeIfLast
          // sieht activities.size > 0). Externe Arbeit läuft weiter und
          // blockiert die Wiederaufnahme bewusst (ADR-0076).
          for (const entry of [...session.activities.values()]) {
            if (entry.source !== "external") await this.endActivity(record.id, entry.id, 1);
          }
        }
        if (session.handle) keepWorkers.push(record.id);
        if (!session.handle) {
          session.record.controlMode = "observed";
          this.persist(session.record);
          await this.emitSystem(session, "session.recovered", {
            events: events.length,
            lastSeq,
            controllable: false,
            // 2026-10-25: whether the session was mid-turn — only then is
            // "nur noch lesbar" a real loss worth a bell warning.
            wasWorking: session.record.status === "working",
          });
          return "uncontrolled";
        }
        await this.emitSystem(session, "session.recovered", {
          events: events.length,
          lastSeq,
          controllable: true,
        });
        return "recovered";
      } catch (err) {
        await this.setStatus(session, "error");
        await this.emitSystem(session, "session.recovery_failed", {
          reason: err instanceof Error ? err.message : String(err),
        });
        return "failed";
      }
    };
    // BUG-0050: sessions are independent and `adapter.recover` mostly waits for a process or a
    // handshake — one after the other that was 12–14 s for 25 sessions (K7: < 3 s).
    const timings: { id: string; adapter: string; ms: number }[] = [];
    const outcomes = await mapLimit(persisted, RECOVERY_CONCURRENCY, async (record) => {
      const started = performance.now();
      const outcome = await recoverOne(record);
      timings.push({ id: record.id, adapter: record.adapter, ms: Math.round(performance.now() - started) });
      return outcome;
    });
    for (const outcome of outcomes) {
      if (outcome === "recovered") recovered++;
      else if (outcome === "failed") failed++;
      else uncontrolled++;
    }
    const sessionsMs = Math.round(performance.now() - t0);

    const tailStart = performance.now();
    await this.flow.reconcile();
    const reconcileMs = Math.round(performance.now() - tailStart);
    for (const live of this.live.values()) await this.healWaitingApproval(live, true);
    const healMs = Math.round(performance.now() - tailStart) - reconcileMs;
    for (const sessionId of this.queue.sessionsWithEntries()) this.scheduleDrain(sessionId);
    const reapStart = performance.now();
    const reaped = await this.runner.reapOrphans(keepWorkers).catch(() => []);
    const reapMs = Math.round(performance.now() - reapStart);
    const elapsed = performance.now() - t0;
    this.metrics?.gauge("recovery_ms", elapsed);
    if (elapsed > this.recoveryBudgetMs) {
      // Where the time goes: without this a slow start is only "12 s", never "which adapter".
      const perAdapter: Record<string, { sessions: number; totalMs: number; maxMs: number }> = {};
      for (const t of timings) {
        const entry = (perAdapter[t.adapter] ??= { sessions: 0, totalMs: 0, maxMs: 0 });
        entry.sessions++;
        entry.totalMs += t.ms;
        entry.maxMs = Math.max(entry.maxMs, t.ms);
      }
      const slowest = [...timings].sort((a, b) => b.ms - a.ms).slice(0, 5).map((t) => ({ session: t.id.slice(0, 8), adapter: t.adapter, ms: t.ms }));
      this.logger.warn("recovery exceeded K7 budget", { elapsedMs: Math.round(elapsed), budgetMs: this.recoveryBudgetMs });
      this.logger.info("recovery detail", { sessionsMs, reconcileMs, healMs, reapMs, perAdapter, slowest });
    }
    return { recovered, failed, reaped, uncontrolled };
  }





  /**
   * `keepWorkers`: a planned restart with a runner whose workers outlive
   * the hub (tmux). Sessions keep their status and running turns go on;
   * the next start adopts them like after a crash (ADR-0014). Without it,
   * every session is stopped — workers that die with the hub.
   */
  protected async shutdownImpl(options: { keepWorkers?: boolean } = {}): Promise<void> {
    this.shuttingDown = true;
    clearInterval(this.heartbeatTimer);
    this.recovery.close();
    if (options.keepWorkers) {
      await this.store.flush();
      return;
    }
    for (const [id, session] of this.live) {
      if (session.record.status === "stopped" || session.record.status === "stopping") continue;
      // ADR-0133: ein wiederaufnehmbarer Lauf wird nur getrennt — „Stop“ wäre sein Ende.
      const adapter = this.registry.get(session.record.adapter)?.adapter as ResumableAdapter | undefined;
      if (await adapter?.resumesWhileIdle?.(id).catch(() => false)) {
        session.abort.abort();
        await adapter!.detach?.(id);
        continue;
      }
      await this.stopImpl(id).catch(() => undefined);
    }
    await this.store.flush();
  }

  /** EPIC-P15 T15.3: the turn ended — send the oldest queued prompt. One at a time:
   * its own turn end sends the next. */
  protected override scheduleDrain(sessionId: string): void {
    if (this.draining.has(sessionId) || this.queue.count(sessionId) === 0) return;
    this.draining.add(sessionId);
    setTimeout(() => {
      this.draining.delete(sessionId);
      void this.drainNext(sessionId)
        .catch((err) => this.logger.warn("queue drain failed", { sessionId, err: err instanceof Error ? err.message : String(err) }));
    }, 0);
  }

  /** Serializes queue work and workspace cleanup with session input, so a
   * prompt cannot reopen a worktree while archive or delete removes it. */
  protected chainWork<T>(sessionId: string, work: () => Promise<T>): Promise<T> {
    const previous = this.steerQueue.get(sessionId) ?? Promise.resolve();
    const run = previous.then(
      () => work(),
      () => work(),
    );
    const settled = run.then(
      () => undefined,
      () => undefined,
    );
    this.steerQueue.set(sessionId, settled);
    void settled.then(() => {
      if (this.steerQueue.get(sessionId) === settled) this.steerQueue.delete(sessionId);
    });
    return run;
  }

  /** T17.4: check, take and submit run as one task inside the session's
   * steer chain. A prompt steer that came in mid-flight has fully settled
   * by then (its status flip can lag behind its own spawn), so a queued
   * entry is never sent into a turn it was never queued for — the wait
   * stays pinned to the turn that ended (occupant pinning). */
  protected drainNext(sessionId: string): Promise<void> {
    return this.chainWork(sessionId, () => this.drainSlot(sessionId));
  }

  /** BUG-0272 (ADR-0116): welches Modell diese Session nutzt — der Endpoint, dessen
   * Pforte gilt. Ohne Pforten-Eintrag (Cloud) ist der Endpoint ungedeckelt. */
  protected override inferenzEndpoint(session: LiveSession): string | null {
    const ausKonfig = this.registry.get(session.record.adapter)?.config?.["model"];
    const modell = session.record.model ?? (typeof ausKonfig === "string" ? ausKonfig : null);
    return modell ?? null;
  }

  /** Ist der Modell-Endpoint dieser Session gerade belegt (oder ihr Lease weg)? */
  protected override inferenzVoll(session: LiveSession): boolean {
    const endpoint = this.inferenzEndpoint(session);
    if (!endpoint || !this.pforte) return false;
    return !this.pforte.frei(endpoint, session.record.id);
  }

  /** Zug begins: hold the endpoint for the whole turn, not just the steer call. */
  protected override reserviereInferenz(session: LiveSession): void {
    const endpoint = this.inferenzEndpoint(session);
    if (!endpoint || !this.pforte) return;
    this.pforte.reservieren({
      endpoint,
      inhaber: session.record.id,
      priorität: "interaktiv",
      warum: "Zug",
      promptToken: null,
      maxToken: null,
    });
  }

  /** Turn ends (any direction): give the endpoint back, keep the KV lease. */
  protected override gebeInferenzFrei(session: LiveSession): void {
    const endpoint = this.inferenzEndpoint(session);
    if (!endpoint || !this.pforte) return;
    this.pforte.freigeben(endpoint, session.record.id);
  }

  protected override canDrain(session: LiveSession): boolean {
    // BUG-0272: ein gedeckelter Endpoint, der gerade einer anderen Sitzung gehört,
    // ist für diese Session geschlossen — die Meldung bleibt in der Warteschlange
    // und kommt, sobald der Weckruf der Pforte diese Session weckt.
    if (this.inferenzVoll(session)) return false;
    return session.record.status === "idle" ||
      (session.record.status === "working" && session.mainTurnIdle === true && !session.turnFailed &&
        this.registry.get(session.record.adapter)?.capabilities.midTurnInput === true);
  }

  protected async drainSlot(sessionId: string): Promise<void> {
    const session = this.live.get(sessionId);
    if (!session || !this.canDrain(session)) return;
    // BUG-0163: Auf langsamen Maschinen kann der Working-Flip eines eben
    // abgeschlossenen Steers noch in einem parallelen Microtask nachlaufen
    // (sein Adapter-Callback feuert turn("working") knapp vor resolve).
    // Ein Macrotask-Yield + Re-Check schließt das Fenster, bevor etwas
    // Gesendetes in einen längst begonnenen Zug läuft (Occupant-Pinning).
    await new Promise<void>((resolve) => setImmediate(resolve));
    // BUG-0286: Der Flip selbst wartet auf Journal-I/O — erst die schon
    // gemeldeten Zugwechsel abarbeiten, dann entscheiden.
    await session.lifecycle;
    if (!this.canDrain(session)) return;
    const item = this.queue.list(sessionId)[0];
    if (!item) return;
    if (this.uncertainQueue.has(item.id)) {
      if (this.hasSeenInput(sessionId, item.id)) {
        this.queue.remove(sessionId, item.id);
        this.uncertainQueue.delete(item.id);
        this.scheduleDrain(sessionId);
      } else {
        await this.setStatus(session, "error");
        await this.emitSystem(session, "session.recovery_blocked", { detail: "Annahme einer vorgemerkten Nachricht ist unklar. Verlauf prüfen; nicht automatisch erneut senden.", queueId: item.id });
      }
      return;
    }
    await this.deliverQueued(session, item);
  }

  /** EPIC-P15 T15.3: what is waiting in this session. */
}
